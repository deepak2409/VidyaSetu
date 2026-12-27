import bcrypt from 'bcryptjs';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { requireRoles, requireTenantAuth } from '../middleware/tenantAuth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);
router.use(requireRoles('SUPER_ADMIN'));

const provisionTenantSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(200),
  shortName: z.string().trim().max(80).optional(),
  board: z.string().trim().max(30).default('CBSE'),
  affiliationNo: z.string().trim().max(50).optional(),
  customDomain: z.string().trim().max(255).optional(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#1E40AF'),
  secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#0F172A'),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  academicYear: z.string().trim().max(20).default('2026-27'),
  subscriptionPlan: z.string().trim().max(40).default('GROWTH'),
  adminFullName: z.string().trim().min(2).max(150),
  adminPhone: z.string().trim().min(8).max(20),
  adminEmail: z.string().email().optional(),
  adminPassword: z.string().min(8).max(200).default('Password@123'),
});

const generateSaasBillingSchema = z.object({
  billingPeriodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  billingPeriodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  schoolId: z.string().uuid().optional(),
});

const SAAS_PRICE_PER_STUDENT_PAISE = 1000; // ₹10 / active student / month
const GST_RATE = 0.18;

/**
 * GET /api/super-admin/tenants
 */
router.get('/tenants', asyncHandler(async (_req: Request, res: Response) => {
  const result = await query(
    `SELECT sc.*,
            (
              SELECT COUNT(*)::int FROM students st
              WHERE st.school_id = sc.id AND st.status = 'ACTIVE'
            ) AS active_students_count
     FROM schools sc
     ORDER BY sc.created_at DESC`
  );

  res.json({ tenants: result.rows, count: result.rowCount });
}));

/**
 * POST /api/super-admin/tenants/provision
 * Atomically provisions a new school tenant, initial SCHOOL_ADMIN user, and certificate counters.
 */
router.post('/tenants/provision', asyncHandler(async (req: Request, res: Response) => {
  const parsed = provisionTenantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid tenant provisioning payload', details: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const passwordHash = await bcrypt.hash(d.adminPassword, 10);

  const provisioned = await withTransaction(async (client) => {
    const schoolRes = await client.query<{ id: string; slug: string }>(
      `INSERT INTO schools (
         slug, name, short_name, board, affiliation_no, custom_domain,
         primary_color, secondary_color, city, state, academic_year, subscription_plan
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        d.slug.toLowerCase(),
        d.name,
        d.shortName ?? null,
        d.board,
        d.affiliationNo ?? null,
        d.customDomain ?? null,
        d.primaryColor,
        d.secondaryColor,
        d.city ?? null,
        d.state ?? null,
        d.academicYear,
        d.subscriptionPlan,
      ]
    );
    const school = schoolRes.rows[0];

    const adminRes = await client.query(
      `INSERT INTO users (
         school_id, role, full_name, phone, email, password_hash, designation, is_active
       )
       VALUES ($1, 'SCHOOL_ADMIN', $2, $3, $4, $5, 'Principal / School Admin', TRUE)
       RETURNING id, school_id, role, full_name, phone, email, designation, is_active`,
      [school.id, d.adminFullName, d.adminPhone, d.adminEmail ?? null, passwordHash]
    );

    const slugCode = d.slug.slice(0, 4).toUpperCase();
    for (const [certType, code] of [
      ['BONAFIDE', 'BON'],
      ['TRANSFER', 'TC'],
      ['CHARACTER', 'CHR'],
    ] as const) {
      await client.query(
        `INSERT INTO school_certificate_counters (
           school_id, certificate_type, prefix, academic_year, last_seq
         )
         VALUES ($1, $2, $3, $4, 0)
         ON CONFLICT (school_id, certificate_type, academic_year) DO NOTHING`,
        [school.id, certType, `${slugCode}/${code}/${d.academicYear}/`, d.academicYear]
      );
    }

    return {
      school,
      adminUser: adminRes.rows[0],
    };
  });

  res.status(201).json(provisioned);
}));

/**
 * POST /api/super-admin/billing/generate-monthly
 * Generates monthly ₹10/active-student + 18% GST SaaS invoices for schools.
 */
router.post('/billing/generate-monthly', asyncHandler(async (req: Request, res: Response) => {
  const parsed = generateSaasBillingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid billing payload', details: parsed.error.flatten() });
    return;
  }

  const { billingPeriodStart, billingPeriodEnd, schoolId } = parsed.data;
  const periodTag = billingPeriodStart.slice(0, 7).replace('-', '');

  const invoices = await withTransaction(async (client) => {
    const schoolsRes = await client.query<{
      id: string;
      slug: string;
      name: string;
      active_students: string;
    }>(
      `SELECT sc.id, sc.slug, sc.name,
              COUNT(st.id) FILTER (WHERE st.status = 'ACTIVE')::text AS active_students
       FROM schools sc
       LEFT JOIN students st ON st.school_id = sc.id
       WHERE sc.is_active = TRUE
         AND ($1::uuid IS NULL OR sc.id = $1)
       GROUP BY sc.id`,
      [schoolId ?? null]
    );

    const created = [];
    for (const sc of schoolsRes.rows) {
      const activeCount = Number(sc.active_students || 0);
      const amountPaise = activeCount * SAAS_PRICE_PER_STUDENT_PAISE;
      const gstPaise = Math.round(amountPaise * GST_RATE);
      const totalPaise = amountPaise + gstPaise;
      const invoiceNo = `SAAS-${periodTag}-${sc.slug.toUpperCase()}`;

      const invRes = await client.query(
        `INSERT INTO saas_school_invoices (
           school_id, invoice_no, billing_period_start, billing_period_end,
           active_students_count, amount_paise, gst_paise, total_paise, status
         )
         VALUES ($1, $2, $3::date, $4::date, $5, $6, $7, $8, 'PENDING')
         ON CONFLICT (invoice_no) DO UPDATE SET
           active_students_count = EXCLUDED.active_students_count,
           amount_paise = EXCLUDED.amount_paise,
           gst_paise = EXCLUDED.gst_paise,
           total_paise = EXCLUDED.total_paise
         RETURNING *`,
        [
          sc.id,
          invoiceNo,
          billingPeriodStart,
          billingPeriodEnd,
          activeCount,
          amountPaise,
          gstPaise,
          totalPaise,
        ]
      );
      created.push(invRes.rows[0]);
    }

    return created;
  });

  res.status(201).json({
    ratePerStudentPaise: SAAS_PRICE_PER_STUDENT_PAISE,
    gstRate: GST_RATE,
    invoicesCount: invoices.length,
    invoices,
  });
}));

/**
 * GET /api/super-admin/billing/invoices
 */
router.get('/billing/invoices', asyncHandler(async (_req: Request, res: Response) => {
  const result = await query(
    `SELECT si.*, sc.slug AS school_slug, sc.name AS school_name
     FROM saas_school_invoices si
     INNER JOIN schools sc ON sc.id = si.school_id
     ORDER BY si.billing_period_start DESC, sc.name ASC`
  );

  res.json({ invoices: result.rows, count: result.rowCount });
}));

export default router;
