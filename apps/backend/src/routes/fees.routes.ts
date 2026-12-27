import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import Razorpay from 'razorpay';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);

const createInvoiceSchema = z.object({
  studentId: z.string().uuid(),
  invoiceNo: z.string().trim().min(1).max(60),
  academicYear: z.string().trim().max(20).optional(),
  termLabel: z.string().trim().min(1).max(40),
  description: z.string().trim().min(1).max(300),
  lineItems: z
    .array(
      z.object({
        label: z.string().trim().min(1),
        amountPaise: z.number().int().nonnegative(),
      })
    )
    .optional(),
  amountPaise: z.number().int().positive(),
  lateFeePaise: z.number().int().nonnegative().optional(),
  discountPaise: z.number().int().nonnegative().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(1),
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
});

function getRazorpayClient(): Razorpay {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured');
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

/**
 * GET /api/fees/invoices
 * Lists fee invoices scoped strictly to JWT schoolId (and parent's children when role === PARENT).
 */
router.get(
  '/invoices',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : null;
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const termLabel = typeof req.query.termLabel === 'string' ? req.query.termLabel : null;

  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

  const result = await query(
    `SELECT fi.id, fi.invoice_no, fi.student_id, st.full_name AS student_name,
            st.admission_no, c.display_name AS class_name,
            fi.academic_year, fi.term_label, fi.description, fi.line_items,
            fi.amount_paise, fi.late_fee_paise, fi.discount_paise, fi.paid_paise,
            GREATEST(fi.amount_paise + fi.late_fee_paise - fi.discount_paise - fi.paid_paise, 0) AS balance_paise,
            fi.currency, fi.due_date, fi.status,
            fi.razorpay_order_id, fi.razorpay_payment_id, fi.payment_method, fi.paid_at,
            fi.created_at
     FROM fee_invoices fi
     INNER JOIN students st ON st.id = fi.student_id AND st.school_id = fi.school_id
     LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
     WHERE fi.school_id = $1
       AND ($2::uuid IS NULL OR st.parent_user_id = $2)
       AND ($3::uuid IS NULL OR fi.student_id = $3)
       AND ($4::text IS NULL OR fi.status = $4)
       AND ($5::text IS NULL OR fi.term_label = $5)
     ORDER BY fi.due_date DESC, fi.created_at DESC`,
    [schoolId, parentFilter, studentId, status, termLabel]
  );

  res.json({ invoices: result.rows, count: result.rowCount });
}));

/**
 * GET /api/fees/summary
 * Returns fee collection summary for the tenant school (or parent's children).
 */
router.get(
  '/summary',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

  const result = await query<{
    total_billed_paise: string;
    total_collected_paise: string;
    total_pending_paise: string;
    overdue_count: string;
  }>(
    `SELECT
       COALESCE(SUM(fi.amount_paise + fi.late_fee_paise - fi.discount_paise), 0)::text AS total_billed_paise,
       COALESCE(SUM(fi.paid_paise), 0)::text AS total_collected_paise,
       COALESCE(SUM(GREATEST(fi.amount_paise + fi.late_fee_paise - fi.discount_paise - fi.paid_paise, 0)), 0)::text AS total_pending_paise,
       COUNT(*) FILTER (WHERE fi.status = 'OVERDUE')::text AS overdue_count
     FROM fee_invoices fi
     INNER JOIN students st ON st.id = fi.student_id AND st.school_id = fi.school_id
     WHERE fi.school_id = $1
       AND fi.status <> 'CANCELLED'
       AND ($2::uuid IS NULL OR st.parent_user_id = $2)`,
    [schoolId, parentFilter]
  );

  const row = result.rows[0];
  res.json({
    totalBilledPaise: Number(row.total_billed_paise),
    totalCollectedPaise: Number(row.total_collected_paise),
    totalPendingPaise: Number(row.total_pending_paise),
    overdueCount: Number(row.overdue_count),
  });
}));

/**
 * POST /api/fees/invoices
 */
router.post(
  '/invoices',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = createInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invoice payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const studentCheck = await query<{ id: string }>(
      `SELECT id FROM students WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [d.studentId, schoolId]
    );
    if (studentCheck.rowCount === 0) {
      res.status(404).json({ error: 'Student not found in this school' });
      return;
    }

    const isOverdue = new Date(d.dueDate) < new Date(new Date().toISOString().slice(0, 10));
    const inserted = await query(
      `INSERT INTO fee_invoices (
         school_id, student_id, invoice_no, academic_year, term_label,
         description, line_items, amount_paise, late_fee_paise, discount_paise,
         due_date, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        schoolId,
        d.studentId,
        d.invoiceNo,
        d.academicYear || '2026-27',
        d.termLabel,
        d.description,
        JSON.stringify(d.lineItems || []),
        d.amountPaise,
        d.lateFeePaise ?? 0,
        d.discountPaise ?? 0,
        d.dueDate,
        isOverdue ? 'OVERDUE' : 'PENDING',
      ]
    );

    res.status(201).json({ invoice: inserted.rows[0] });
  }));

/**
 * POST /api/fees/invoices/:invoiceId/create-order
 * Creates a Razorpay order for the outstanding invoice balance.
 */
router.post(
  '/invoices/:invoiceId/create-order',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const invoiceId = String(req.params.invoiceId || '');
    const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

    const invRes = await query<{
      id: string;
      invoice_no: string;
      amount_paise: number;
      late_fee_paise: number;
      discount_paise: number;
      paid_paise: number;
      currency: string;
      status: string;
      student_name: string;
    }>(
      `SELECT fi.id, fi.invoice_no, fi.amount_paise, fi.late_fee_paise,
              fi.discount_paise, fi.paid_paise, fi.currency, fi.status,
              st.full_name AS student_name
       FROM fee_invoices fi
       INNER JOIN students st ON st.id = fi.student_id AND st.school_id = fi.school_id
       WHERE fi.id = $1
         AND fi.school_id = $2
         AND ($3::uuid IS NULL OR st.parent_user_id = $3)
       LIMIT 1`,
      [invoiceId, schoolId, parentFilter]
    );

    if (invRes.rowCount === 0) {
      res.status(404).json({ error: 'Fee invoice not found' });
      return;
    }

    const invoice = invRes.rows[0];
    if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
      res.status(400).json({ error: `Cannot create order for invoice with status ${invoice.status}` });
      return;
    }

    const payablePaise =
      invoice.amount_paise + invoice.late_fee_paise - invoice.discount_paise - invoice.paid_paise;
    if (payablePaise <= 0) {
      res.status(400).json({ error: 'Invoice has no remaining balance' });
      return;
    }

    const rzp = getRazorpayClient();
    const order = await rzp.orders.create({
      amount: payablePaise,
      currency: invoice.currency || 'INR',
      receipt: invoice.invoice_no,
      notes: {
        school_id: schoolId,
        invoice_id: invoice.id,
        invoice_no: invoice.invoice_no,
        student_name: invoice.student_name,
      },
    });

    await query(
      `UPDATE fee_invoices
       SET razorpay_order_id = $1, updated_at = NOW()
       WHERE id = $2 AND school_id = $3`,
      [order.id, invoice.id, schoolId]
    );

    res.json({
      orderId: order.id,
      amountPaise: payablePaise,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      invoiceId: invoice.id,
      invoiceNo: invoice.invoice_no,
    });
  }));

/**
 * POST /api/fees/invoices/:invoiceId/verify-payment
 * Verifies client-side Razorpay checkout signature and marks invoice PAID atomically.
 */
router.post(
  '/invoices/:invoiceId/verify-payment',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = verifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment verification payload', details: parsed.error.flatten() });
      return;
    }

    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpaySignature, 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({ error: 'Invalid Razorpay payment signature' });
      return;
    }

    const invoiceId = String(req.params.invoiceId || '');
    const auth = req.auth!;
    const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

    const updated = await withTransaction(async (client) => {
      const checkRes = await client.query<{ id: string }>(
        `SELECT fi.id
         FROM fee_invoices fi
         INNER JOIN students st ON st.id = fi.student_id AND st.school_id = fi.school_id
         WHERE fi.id = $1
           AND fi.school_id = $2
           AND fi.razorpay_order_id = $3
           AND ($4::uuid IS NULL OR st.parent_user_id = $4)
         FOR UPDATE OF fi`,
        [invoiceId, schoolId, razorpayOrderId, parentFilter]
      );

      if (checkRes.rowCount === 0) {
        return null;
      }

      const updateRes = await client.query(
        `UPDATE fee_invoices
         SET status = 'PAID',
             paid_paise = GREATEST(amount_paise + late_fee_paise - discount_paise, 0),
             razorpay_payment_id = $1,
             payment_method = COALESCE(payment_method, 'RAZORPAY_CHECKOUT'),
             paid_at = COALESCE(paid_at, NOW()),
             updated_at = NOW()
         WHERE id = $2 AND school_id = $3
         RETURNING *`,
        [razorpayPaymentId, invoiceId, schoolId]
      );

      return updateRes.rows[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'Matching invoice/order not found for this school' });
      return;
    }

    res.json({ verified: true, invoice: updated });
  }));

export default router;
