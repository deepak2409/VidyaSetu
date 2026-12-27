import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Request, Response, Router } from 'express';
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

const createEnquirySchema = z.object({
  studentName: z.string().trim().min(1).max(150),
  applyingGrade: z.string().trim().min(1).max(20),
  parentName: z.string().trim().min(1).max(150),
  parentPhone: z.string().trim().min(8).max(20),
  parentEmail: z.string().email().optional(),
  previousSchool: z.string().trim().max(200).optional(),
  source: z.string().trim().max(50).optional(),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  address: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const updateEnquiryStatusSchema = z.object({
  status: z.enum([
    'NEW',
    'CONTACTED',
    'VISIT_SCHEDULED',
    'ASSESSMENT_DONE',
    'OFFERED',
    'CLOSED',
  ]),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const convertEnquirySchema = z.object({
  admissionNo: z.string().trim().min(1).max(50).optional(),
  section: z.string().trim().min(1).max(10).default('A'),
  rollNo: z.string().trim().max(20).optional(),
  gender: z.enum(['M', 'F', 'O']).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  q1AmountPaise: z.number().int().positive().default(650000),
  q1DueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  q1Description: z.string().trim().max(300).optional(),
});

/**
 * GET /api/admissions/enquiries
 */
router.get(
  '/enquiries',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const status = typeof req.query.status === 'string' ? req.query.status : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : null;

    const result = await query(
      `SELECT ae.*, u.full_name AS assigned_to_name
       FROM admission_enquiries ae
       LEFT JOIN users u ON u.id = ae.assigned_to AND u.school_id = ae.school_id
       WHERE ae.school_id = $1
         AND ($2::text IS NULL OR ae.status = $2)
         AND ($3::text IS NULL OR ae.student_name ILIKE '%' || $3 || '%'
              OR ae.parent_phone ILIKE '%' || $3 || '%'
              OR ae.enquiry_no ILIKE '%' || $3 || '%')
       ORDER BY ae.created_at DESC`,
      [schoolId, status, search]
    );

    res.json({ enquiries: result.rows, count: result.rowCount });
  }));

/**
 * POST /api/admissions/enquiries
 */
router.post(
  '/enquiries',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = createEnquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid enquiry payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const enquiryNo = `ENQ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const inserted = await query(
      `INSERT INTO admission_enquiries (
         school_id, enquiry_no, student_name, applying_grade,
         parent_name, parent_phone, parent_email, previous_school,
         source, status, assigned_to, follow_up_date, address, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'NEW', $10, $11::date, $12, $13)
       RETURNING *`,
      [
        schoolId,
        enquiryNo,
        d.studentName,
        d.applyingGrade,
        d.parentName,
        d.parentPhone,
        d.parentEmail ?? null,
        d.previousSchool ?? null,
        d.source || 'WALK_IN',
        auth.userId,
        d.followUpDate ?? null,
        d.address ?? null,
        d.notes ?? null,
      ]
    );

    res.status(201).json({ enquiry: inserted.rows[0] });
  }));

/**
 * PATCH /api/admissions/enquiries/:id/status
 */
router.patch(
  '/enquiries/:id/status',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const enquiryId = String(req.params.id || '');
    const parsed = updateEnquiryStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status payload', details: parsed.error.flatten() });
      return;
    }

    const updated = await query(
      `UPDATE admission_enquiries
       SET status = $1,
           follow_up_date = COALESCE($2::date, follow_up_date),
           notes = COALESCE($3, notes),
           updated_at = NOW()
       WHERE id = $4 AND school_id = $5
       RETURNING *`,
      [
        parsed.data.status,
        parsed.data.followUpDate ?? null,
        parsed.data.notes ?? null,
        enquiryId,
        schoolId,
      ]
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Admission enquiry not found' });
      return;
    }

    res.json({ enquiry: updated.rows[0] });
  }));

/**
 * POST /api/admissions/enquiries/:id/convert
 * 1-click transactional conversion into enrolled student + Q1 fee invoice.
 */
router.post(
  '/enquiries/:id/convert',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const enquiryId = String(req.params.id || '');
    const parsed = convertEnquirySchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversion payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const defaultPasswordHash = await bcrypt.hash('Password@123', 10);

    const outcome = await withTransaction(async (client) => {
      const enqRes = await client.query<{
        id: string;
        enquiry_no: string;
        student_name: string;
        applying_grade: string;
        parent_name: string;
        parent_phone: string;
        parent_email: string | null;
        address: string | null;
        status: string;
        converted_student_id: string | null;
      }>(
        `SELECT id, enquiry_no, student_name, applying_grade, parent_name,
                parent_phone, parent_email, address, status, converted_student_id
         FROM admission_enquiries
         WHERE id = $1 AND school_id = $2
         FOR UPDATE`,
        [enquiryId, schoolId]
      );

      if (enqRes.rowCount === 0) {
        throw Object.assign(new Error('Admission enquiry not found'), { statusCode: 404 });
      }

      const enq = enqRes.rows[0];
      if (enq.status === 'ADMITTED' || enq.converted_student_id) {
        throw Object.assign(new Error('Enquiry has already been converted to an enrolled student'), {
          statusCode: 409,
        });
      }

      const schoolRes = await client.query<{ academic_year: string; slug: string }>(
        `SELECT academic_year, slug FROM schools WHERE id = $1 LIMIT 1`,
        [schoolId]
      );
      const academicYear = schoolRes.rows[0]?.academic_year || '2026-27';
      const schoolSlugPrefix = (schoolRes.rows[0]?.slug || 'SCH').slice(0, 4).toUpperCase();

      const displayName = `Class ${enq.applying_grade}-${d.section}`;
      const clsRes = await client.query<{ id: string }>(
        `INSERT INTO classes (school_id, academic_year, grade, section, display_name)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (school_id, academic_year, grade, section)
         DO UPDATE SET display_name = EXCLUDED.display_name
         RETURNING id`,
        [schoolId, academicYear, enq.applying_grade, d.section, displayName]
      );
      const classId = clsRes.rows[0].id;

      // Link or create parent user inside the same school tenant
      const existingParentRes = await client.query<{ id: string }>(
        `SELECT id FROM users
         WHERE school_id = $1 AND phone = $2
         LIMIT 1`,
        [schoolId, enq.parent_phone]
      );

      let parentUserId: string;
      if (existingParentRes.rowCount && existingParentRes.rowCount > 0) {
        parentUserId = existingParentRes.rows[0].id;
      } else {
        const createdParent = await client.query<{ id: string }>(
          `INSERT INTO users (
             school_id, role, full_name, phone, email, password_hash, designation, is_active
           )
           VALUES ($1, 'PARENT', $2, $3, $4, $5, 'Parent', TRUE)
           RETURNING id`,
          [schoolId, enq.parent_name, enq.parent_phone, enq.parent_email, defaultPasswordHash]
        );
        parentUserId = createdParent.rows[0].id;
      }

      const admissionNo =
        d.admissionNo ||
        `${schoolSlugPrefix}-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const studentRes = await client.query<{ id: string; admission_no: string }>(
        `INSERT INTO students (
           school_id, admission_no, roll_no, full_name, class_id,
           parent_user_id, parent_name, parent_phone, gender, dob, address, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, 'ACTIVE')
         RETURNING *`,
        [
          schoolId,
          admissionNo,
          d.rollNo ?? null,
          enq.student_name,
          classId,
          parentUserId,
          enq.parent_name,
          enq.parent_phone,
          d.gender ?? null,
          d.dob ?? null,
          enq.address ?? null,
        ]
      );
      const student = studentRes.rows[0];

      const dueDate =
        d.q1DueDate ||
        new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const invoiceNo = `INV-${schoolSlugPrefix}-Q1-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const description =
        d.q1Description || `Q1 Admission & Tuition Fee (${academicYear})`;

      const invoiceRes = await client.query(
        `INSERT INTO fee_invoices (
           school_id, student_id, invoice_no, academic_year, term_label,
           description, line_items, amount_paise, due_date, status
         )
         VALUES ($1, $2, $3, $4, 'Q1', $5, $6::jsonb, $7, $8::date, 'PENDING')
         RETURNING *`,
        [
          schoolId,
          student.id,
          invoiceNo,
          academicYear,
          description,
          JSON.stringify([{ label: description, amountPaise: d.q1AmountPaise }]),
          d.q1AmountPaise,
          dueDate,
        ]
      );

      const updatedEnq = await client.query(
        `UPDATE admission_enquiries
         SET status = 'ADMITTED',
             converted_student_id = $1,
             updated_at = NOW()
         WHERE id = $2 AND school_id = $3
         RETURNING *`,
        [student.id, enquiryId, schoolId]
      );

      return {
        enquiry: updatedEnq.rows[0],
        student,
        q1Invoice: invoiceRes.rows[0],
      };
    });

    res.status(201).json(outcome);
  }));

export default router;
