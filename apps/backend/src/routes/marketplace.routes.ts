import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import Razorpay from 'razorpay';
import { Orders } from 'razorpay/dist/types/orders';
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

const checkoutSchema = z.object({
  studentId: z.string().uuid().optional(),
  deliveryAddress: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(100),
      })
    )
    .min(1),
});

const updateVendorOrderStatusSchema = z.object({
  fulfillmentStatus: z.enum([
    'PLACED',
    'CONFIRMED',
    'PACKED',
    'DISPATCHED',
    'DELIVERED',
    'CANCELLED',
  ]),
  trackingNote: z.string().trim().max(300).optional(),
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
 * GET /api/marketplace/vendors
 * Lists vendors strictly scoped to JWT schoolId.
 */
router.get('/vendors', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const status = typeof req.query.status === 'string' ? req.query.status : 'APPROVED';

  const result = await query(
    `SELECT id, business_name, category, gstin, contact_name, contact_phone,
            contact_email, address, razorpay_linked_account_id, commission_bps,
            status, approved_at, created_at
     FROM vendors
     WHERE school_id = $1
       AND ($2::text = 'ALL' OR status = $2)
     ORDER BY business_name ASC`,
    [schoolId, status]
  );

  res.json({ vendors: result.rows, count: result.rowCount });
}));

/**
 * GET /api/marketplace/products
 * Lists active catalog products from approved vendors within JWT schoolId.
 */
router.get('/products', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const category = typeof req.query.category === 'string' ? req.query.category : null;
  const vendorId = typeof req.query.vendorId === 'string' ? req.query.vendorId : null;

  const result = await query(
    `SELECT mp.id, mp.vendor_id, v.business_name AS vendor_name,
            mp.sku, mp.title, mp.description, mp.category,
            mp.price_paise, mp.mrp_paise, mp.stock_qty, mp.image_url, mp.metadata
     FROM marketplace_products mp
     INNER JOIN vendors v ON v.id = mp.vendor_id AND v.school_id = mp.school_id
     WHERE mp.school_id = $1
       AND mp.is_active = TRUE
       AND v.status = 'APPROVED'
       AND ($2::text IS NULL OR mp.category = $2)
       AND ($3::uuid IS NULL OR mp.vendor_id = $3)
     ORDER BY mp.category ASC, mp.title ASC`,
    [schoolId, category, vendorId]
  );

  res.json({ products: result.rows, count: result.rowCount });
}));

/**
 * POST /api/marketplace/checkout
 * Multi-vendor split checkout creating a single Razorpay order with partial_payment: false
 * and Route transfers[] per vendor's razorpay_linked_account_id.
 */
router.post(
  '/checkout',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid checkout payload', details: parsed.error.flatten() });
      return;
    }

    const { studentId, deliveryAddress, items } = parsed.data;

    // Aggregate duplicate productId lines cleanly
    const qtyByProduct = new Map<string, number>();
    for (const item of items) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
    }
    const productIds = Array.from(qtyByProduct.keys());

    const result = await withTransaction(async (client) => {
      if (studentId) {
        const stCheck = await client.query<{ id: string }>(
          `SELECT id FROM students
           WHERE id = $1 AND school_id = $2
             AND ($3::uuid IS NULL OR parent_user_id = $3)
           LIMIT 1`,
          [studentId, schoolId, auth.role === 'PARENT' ? auth.userId : null]
        );
        if (stCheck.rowCount === 0) {
          throw Object.assign(new Error('Student not found for checkout'), { statusCode: 404 });
        }
      }

      const prodRes = await client.query<{
        id: string;
        vendor_id: string;
        sku: string;
        title: string;
        price_paise: number;
        stock_qty: number;
        vendor_name: string;
        commission_bps: number;
        razorpay_linked_account_id: string | null;
      }>(
        `SELECT mp.id, mp.vendor_id, mp.sku, mp.title, mp.price_paise, mp.stock_qty,
                v.business_name AS vendor_name, v.commission_bps, v.razorpay_linked_account_id
         FROM marketplace_products mp
         INNER JOIN vendors v ON v.id = mp.vendor_id AND v.school_id = mp.school_id
         WHERE mp.school_id = $1
           AND mp.id = ANY($2::uuid[])
           AND mp.is_active = TRUE
           AND v.status = 'APPROVED'
         FOR UPDATE OF mp`,
        [schoolId, productIds]
      );

      if (prodRes.rows.length !== productIds.length) {
        throw Object.assign(
          new Error('One or more products are unavailable or belong to an unapproved vendor'),
          { statusCode: 400 }
        );
      }

      interface VendorGroup {
        vendorId: string;
        vendorName: string;
        linkedAccountId: string;
        commissionBps: number;
        subtotalPaise: number;
        items: Array<{
          productId: string;
          sku: string;
          title: string;
          quantity: number;
          unitPricePaise: number;
          lineTotalPaise: number;
        }>;
      }

      const vendorGroups = new Map<string, VendorGroup>();
      let totalPaise = 0;

      for (const prod of prodRes.rows) {
        const qty = qtyByProduct.get(prod.id) || 0;
        if (prod.stock_qty < qty) {
          throw Object.assign(
            new Error(`Insufficient stock for "${prod.title}" (available: ${prod.stock_qty})`),
            { statusCode: 409 }
          );
        }

        if (!prod.razorpay_linked_account_id) {
          throw Object.assign(
            new Error(`Vendor "${prod.vendor_name}" is not configured for Razorpay split payouts`),
            { statusCode: 400 }
          );
        }

        await client.query(
          `UPDATE marketplace_products
           SET stock_qty = stock_qty - $1, updated_at = NOW()
           WHERE id = $2 AND school_id = $3`,
          [qty, prod.id, schoolId]
        );

        const lineTotalPaise = prod.price_paise * qty;
        totalPaise += lineTotalPaise;

        let group = vendorGroups.get(prod.vendor_id);
        if (!group) {
          group = {
            vendorId: prod.vendor_id,
            vendorName: prod.vendor_name,
            linkedAccountId: prod.razorpay_linked_account_id,
            commissionBps: prod.commission_bps,
            subtotalPaise: 0,
            items: [],
          };
          vendorGroups.set(prod.vendor_id, group);
        }

        group.subtotalPaise += lineTotalPaise;
        group.items.push({
          productId: prod.id,
          sku: prod.sku,
          title: prod.title,
          quantity: qty,
          unitPricePaise: prod.price_paise,
          lineTotalPaise,
        });
      }

      const checkoutNo = `CHK-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const checkoutInsert = await client.query<{ id: string }>(
        `INSERT INTO marketplace_checkouts (
           school_id, parent_user_id, student_id, checkout_no,
           total_paise, currency, payment_status, delivery_address
         )
         VALUES ($1, $2, $3, $4, $5, 'INR', 'PENDING', $6)
         RETURNING id`,
        [schoolId, auth.userId, studentId ?? null, checkoutNo, totalPaise, deliveryAddress ?? null]
      );
      const checkoutId = checkoutInsert.rows[0].id;

      const transfers: Array<{
        account: string;
        amount: number;
        currency: 'INR';
        notes: Record<string, string>;
        on_hold: 0 | 1;
      }> = [];
      const vendorOrders = [];

      let vendorIndex = 1;
      for (const group of vendorGroups.values()) {
        const orderNo = `${checkoutNo}-V${vendorIndex++}`;
        const platformFeePaise = Math.round((group.subtotalPaise * group.commissionBps) / 10000);
        const vendorNetPaise = Math.max(group.subtotalPaise - platformFeePaise, 0);

        const voRes = await client.query(
          `INSERT INTO marketplace_vendor_orders (
             school_id, checkout_id, vendor_id, order_no, items,
             subtotal_paise, platform_fee_paise, fulfillment_status
           )
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'PLACED')
           RETURNING *`,
          [
            schoolId,
            checkoutId,
            group.vendorId,
            orderNo,
            JSON.stringify(group.items),
            group.subtotalPaise,
            platformFeePaise,
          ]
        );
        vendorOrders.push(voRes.rows[0]);

        if (vendorNetPaise > 0) {
          transfers.push({
            account: group.linkedAccountId,
            amount: vendorNetPaise,
            currency: 'INR',
            on_hold: 0,
            notes: {
              school_id: schoolId,
              vendor_id: group.vendorId,
              order_no: orderNo,
            },
          });
        }
      }

      const rzp = getRazorpayClient();
      const orderPayload = {
        amount: totalPaise,
        currency: 'INR',
        receipt: checkoutNo,
        partial_payment: false,
        transfers,
        notes: {
          school_id: schoolId,
          checkout_id: checkoutId,
          checkout_no: checkoutNo,
        },
      } as unknown as Orders.RazorpayTransferCreateRequestBody;

      const rzpOrder = await rzp.orders.create(orderPayload);

      await client.query(
        `UPDATE marketplace_checkouts
         SET razorpay_order_id = $1, updated_at = NOW()
         WHERE id = $2 AND school_id = $3`,
        [rzpOrder.id, checkoutId, schoolId]
      );

      return {
        checkoutId,
        checkoutNo,
        razorpayOrderId: rzpOrder.id,
        keyId: process.env.RAZORPAY_KEY_ID,
        totalPaise,
        currency: 'INR',
        partialPayment: false,
        transfers,
        vendorOrders,
      };
    });

    res.status(201).json(result);
  }));

/**
 * GET /api/marketplace/vendor-orders/packing-slips
 * Returns vendor packing slips sorted numerically by student roll_no for classroom distribution.
 */
router.get(
  '/vendor-orders/packing-slips',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'VENDOR'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const vendorId = typeof req.query.vendorId === 'string' ? req.query.vendorId : null;
    const fulfillmentStatus =
      typeof req.query.fulfillmentStatus === 'string' ? req.query.fulfillmentStatus : null;
    const vendorUserFilter = auth.role === 'VENDOR' ? auth.userId : null;

    const result = await query(
      `SELECT mvo.id AS vendor_order_id,
              mvo.order_no,
              mvo.items,
              mvo.subtotal_paise,
              mvo.platform_fee_paise,
              mvo.fulfillment_status,
              mvo.tracking_note,
              mvo.created_at,
              mc.checkout_no,
              mc.payment_status,
              mc.delivery_address,
              v.id AS vendor_id,
              v.business_name AS vendor_name,
              st.id AS student_id,
              st.full_name AS student_name,
              st.admission_no,
              st.roll_no,
              c.display_name AS class_name,
              u.full_name AS parent_name,
              u.phone AS parent_phone
       FROM marketplace_vendor_orders mvo
       INNER JOIN marketplace_checkouts mc
         ON mc.id = mvo.checkout_id AND mc.school_id = mvo.school_id
       INNER JOIN vendors v
         ON v.id = mvo.vendor_id AND v.school_id = mvo.school_id
       INNER JOIN users u
         ON u.id = mc.parent_user_id AND u.school_id = mc.school_id
       LEFT JOIN students st
         ON st.id = mc.student_id AND st.school_id = mc.school_id
       LEFT JOIN classes c
         ON c.id = st.class_id AND c.school_id = st.school_id
       WHERE mvo.school_id = $1
         AND ($2::uuid IS NULL OR v.user_id = $2)
         AND ($3::uuid IS NULL OR mvo.vendor_id = $3)
         AND ($4::text IS NULL OR mvo.fulfillment_status = $4)
       ORDER BY
         c.grade ASC NULLS LAST,
         c.section ASC NULLS LAST,
         COALESCE(NULLIF(regexp_replace(COALESCE(st.roll_no, ''), '\D', '', 'g'), ''), '999999')::int ASC,
         st.roll_no ASC NULLS LAST,
         st.full_name ASC NULLS LAST,
         mvo.created_at DESC`,
      [schoolId, vendorUserFilter, vendorId, fulfillmentStatus]
    );

    res.json({ packingSlips: result.rows, count: result.rowCount });
  }));

/**
 * PATCH /api/marketplace/vendor-orders/:orderId/status
 */
router.patch(
  '/vendor-orders/:orderId/status',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'VENDOR'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const orderId = String(req.params.orderId || '');
    const parsed = updateVendorOrderStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status payload', details: parsed.error.flatten() });
      return;
    }

    const vendorUserFilter = auth.role === 'VENDOR' ? auth.userId : null;

    const updated = await query(
      `UPDATE marketplace_vendor_orders mvo
       SET fulfillment_status = $1,
           tracking_note = COALESCE($2, mvo.tracking_note),
           updated_at = NOW()
       FROM vendors v
       WHERE mvo.id = $3
         AND mvo.school_id = $4
         AND v.id = mvo.vendor_id
         AND v.school_id = mvo.school_id
         AND ($5::uuid IS NULL OR v.user_id = $5)
       RETURNING mvo.*`,
      [
        parsed.data.fulfillmentStatus,
        parsed.data.trackingNote ?? null,
        orderId,
        schoolId,
        vendorUserFilter,
      ]
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Vendor order not found' });
      return;
    }

    res.json({ vendorOrder: updated.rows[0] });
  }));

export default router;
