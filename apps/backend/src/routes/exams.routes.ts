import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { generateNepReportCardPdf } from '../services/reportCardPdf.service';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);

const createTermSchema = z.object({
  academicYear: z.string().trim().min(4).max(20).optional(),
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isPublished: z.boolean().optional(),
});

const bulkMarksSchema = z.object({
  examTermId: z.string().uuid(),
  classId: z.string().uuid(),
  entries: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        subjectName: z.string().trim().min(1).max(100),
        subjectCode: z.string().trim().max(30).optional(),
        maxMarks: z.number().positive().max(1000).default(100),
        marksObtained: z.number().min(0).max(1000),
        grade: z.string().trim().max(10).optional(),
        remarks: z.string().trim().max(300).optional(),
      })
    )
    .min(1),
});

const bulkHolisticSchema = z.object({
  examTermId: z.string().uuid(),
  entries: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        domain: z.string().trim().min(1).max(60),
        competencyCode: z.string().trim().min(1).max(60),
        proficiencyLevel: z.enum(['BEGINNER', 'PROGRESSING', 'PROFICIENT', 'EXEMPLARY']),
        teacherObservation: z.string().trim().max(500).optional(),
        peerFeedback: z.string().trim().max(500).optional(),
        selfReflection: z.string().trim().max(500).optional(),
      })
    )
    .min(1),
});

const feeLockOverrideSchema = z.object({
  feeLockOverride: z.boolean(),
});

function computeCbseGrade(marksObtained: number, maxMarks: number): string {
  const pct = maxMarks > 0 ? (marksObtained / maxMarks) * 100 : 0;
  if (pct >= 91) return 'A1';
  if (pct >= 81) return 'A2';
  if (pct >= 71) return 'B1';
  if (pct >= 61) return 'B2';
  if (pct >= 51) return 'C1';
  if (pct >= 41) return 'C2';
  if (pct >= 33) return 'D';
  return 'E';
}

/**
 * GET /api/exams/terms
 */
router.get('/terms', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const result = await query(
    `SELECT id, academic_year, name, code, start_date, end_date, is_published, created_at
     FROM exam_terms
     WHERE school_id = $1
     ORDER BY academic_year DESC, start_date DESC NULLS LAST`,
    [schoolId]
  );

  res.json({ terms: result.rows, count: result.rowCount });
}));

/**
 * POST /api/exams/terms
 */
router.post(
  '/terms',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = createTermSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid exam term payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const result = await query(
      `INSERT INTO exam_terms (
         school_id, academic_year, name, code, start_date, end_date, is_published
       )
       VALUES ($1, $2, $3, $4, $5::date, $6::date, $7)
       ON CONFLICT (school_id, academic_year, code)
       DO UPDATE SET
         name = EXCLUDED.name,
         start_date = COALESCE(EXCLUDED.start_date, exam_terms.start_date),
         end_date = COALESCE(EXCLUDED.end_date, exam_terms.end_date),
         is_published = EXCLUDED.is_published
       RETURNING *`,
      [
        schoolId,
        d.academicYear || '2026-27',
        d.name,
        d.code,
        d.startDate ?? null,
        d.endDate ?? null,
        d.isPublished ?? false,
      ]
    );

    res.status(201).json({ term: result.rows[0] });
  }));

/**
 * POST /api/exams/marks/bulk-upsert
 */
router.post(
  '/marks/bulk-upsert',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = bulkMarksSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid marks payload', details: parsed.error.flatten() });
      return;
    }

    const { examTermId, classId, entries } = parsed.data;
    for (const entry of entries) {
      if (entry.marksObtained > entry.maxMarks) {
        res.status(400).json({
          error: `marksObtained (${entry.marksObtained}) cannot exceed maxMarks (${entry.maxMarks}) for ${entry.subjectName}`,
        });
        return;
      }
    }

    const saved = await withTransaction(async (client) => {
      const termCheck = await client.query<{ id: string }>(
        `SELECT id FROM exam_terms WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [examTermId, schoolId]
      );
      if (termCheck.rowCount === 0) {
        throw Object.assign(new Error('Exam term not found in this school'), { statusCode: 404 });
      }

      const classCheck = await client.query<{ id: string }>(
        `SELECT id FROM classes WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [classId, schoolId]
      );
      if (classCheck.rowCount === 0) {
        throw Object.assign(new Error('Class not found in this school'), { statusCode: 404 });
      }

      const studentIds = Array.from(new Set(entries.map((e) => e.studentId)));
      const stRes = await client.query<{ id: string }>(
        `SELECT id FROM students WHERE school_id = $1 AND id = ANY($2::uuid[])`,
        [schoolId, studentIds]
      );
      if (stRes.rows.length !== studentIds.length) {
        throw Object.assign(new Error('One or more students do not belong to this school'), {
          statusCode: 400,
        });
      }

      const upsertedRows = [];
      for (const e of entries) {
        const grade = e.grade || computeCbseGrade(e.marksObtained, e.maxMarks);
        const rowRes = await client.query(
          `INSERT INTO exam_subject_marks (
             school_id, exam_term_id, student_id, class_id,
             subject_name, subject_code, max_marks, marks_obtained,
             grade, remarks, entered_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (school_id, exam_term_id, student_id, subject_name)
           DO UPDATE SET
             class_id = EXCLUDED.class_id,
             subject_code = COALESCE(EXCLUDED.subject_code, exam_subject_marks.subject_code),
             max_marks = EXCLUDED.max_marks,
             marks_obtained = EXCLUDED.marks_obtained,
             grade = EXCLUDED.grade,
             remarks = COALESCE(EXCLUDED.remarks, exam_subject_marks.remarks),
             entered_by = EXCLUDED.entered_by,
             updated_at = NOW()
           RETURNING *`,
          [
            schoolId,
            examTermId,
            e.studentId,
            classId,
            e.subjectName,
            e.subjectCode ?? null,
            e.maxMarks,
            e.marksObtained,
            grade,
            e.remarks ?? null,
            auth.userId,
          ]
        );
        upsertedRows.push(rowRes.rows[0]);
      }

      return upsertedRows;
    });

    res.json({ upsertedCount: saved.length, marks: saved });
  }));

/**
 * POST /api/exams/holistic/bulk-upsert
 */
router.post(
  '/holistic/bulk-upsert',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = bulkHolisticSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid holistic assessment payload', details: parsed.error.flatten() });
      return;
    }

    const { examTermId, entries } = parsed.data;
    const saved = await withTransaction(async (client) => {
      const termCheck = await client.query<{ id: string }>(
        `SELECT id FROM exam_terms WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [examTermId, schoolId]
      );
      if (termCheck.rowCount === 0) {
        throw Object.assign(new Error('Exam term not found in this school'), { statusCode: 404 });
      }

      const studentIds = Array.from(new Set(entries.map((e) => e.studentId)));
      const stRes = await client.query<{ id: string }>(
        `SELECT id FROM students WHERE school_id = $1 AND id = ANY($2::uuid[])`,
        [schoolId, studentIds]
      );
      if (stRes.rows.length !== studentIds.length) {
        throw Object.assign(new Error('One or more students do not belong to this school'), {
          statusCode: 400,
        });
      }

      const upserted = [];
      for (const e of entries) {
        const resRow = await client.query(
          `INSERT INTO nep_holistic_assessments (
             school_id, exam_term_id, student_id, domain, competency_code,
             proficiency_level, teacher_observation, peer_feedback, self_reflection, assessed_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (school_id, exam_term_id, student_id, domain, competency_code)
           DO UPDATE SET
             proficiency_level = EXCLUDED.proficiency_level,
             teacher_observation = COALESCE(EXCLUDED.teacher_observation, nep_holistic_assessments.teacher_observation),
             peer_feedback = COALESCE(EXCLUDED.peer_feedback, nep_holistic_assessments.peer_feedback),
             self_reflection = COALESCE(EXCLUDED.self_reflection, nep_holistic_assessments.self_reflection),
             assessed_by = EXCLUDED.assessed_by
           RETURNING *`,
          [
            schoolId,
            examTermId,
            e.studentId,
            e.domain,
            e.competencyCode,
            e.proficiencyLevel,
            e.teacherObservation ?? null,
            e.peerFeedback ?? null,
            e.selfReflection ?? null,
            auth.userId,
          ]
        );
        upserted.push(resRow.rows[0]);
      }

      return upserted;
    });

    res.json({ upsertedCount: saved.length, assessments: saved });
  }));

/**
 * PATCH /api/exams/students/:studentId/fee-lock-override
 */
router.patch(
  '/students/:studentId/fee-lock-override',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = feeLockOverrideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payload', details: parsed.error.flatten() });
      return;
    }

    const studentId = String(req.params.studentId || '');
    const updated = await query(
      `UPDATE students
       SET fee_lock_override = $1, updated_at = NOW()
       WHERE id = $2 AND school_id = $3
       RETURNING id, full_name, admission_no, fee_lock_override`,
      [parsed.data.feeLockOverride, studentId, schoolId]
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    res.json({ student: updated.rows[0] });
  }));

async function handleReportCardPdf(
  req: Request,
  res: Response,
  studentId: string,
  termId: string
): Promise<void> {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

    const studentRes = await query<{
      id: string;
      full_name: string;
      admission_no: string;
      roll_no: string | null;
      dob: string | null;
      parent_name: string | null;
      fee_lock_override: boolean;
      class_name: string | null;
      school_name: string;
      school_address: string | null;
      board: string;
      affiliation_no: string | null;
      primary_color: string;
      academic_year: string;
    }>(
      `SELECT st.id, st.full_name, st.admission_no, st.roll_no,
              st.dob::text, st.parent_name, st.fee_lock_override,
              c.display_name AS class_name,
              sc.name AS school_name, sc.address AS school_address,
              sc.board, sc.affiliation_no, sc.primary_color, sc.academic_year
       FROM students st
       INNER JOIN schools sc ON sc.id = st.school_id
       LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
       WHERE st.id = $1
         AND st.school_id = $2
         AND ($3::uuid IS NULL OR st.parent_user_id = $3)
       LIMIT 1`,
      [studentId, schoolId, parentFilter]
    );

    if (studentRes.rowCount === 0) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    const student = studentRes.rows[0];

    const termRes = await query<{ id: string; name: string; academic_year: string }>(
      `SELECT id, name, academic_year
       FROM exam_terms
       WHERE id = $1 AND school_id = $2
       LIMIT 1`,
      [termId, schoolId]
    );
    if (termRes.rowCount === 0) {
      res.status(404).json({ error: 'Exam term not found' });
      return;
    }
    const term = termRes.rows[0];

    if (!student.fee_lock_override) {
      const overdueRes = await query<{
        id: string;
        invoice_no: string;
        term_label: string;
        due_date: string;
        balance_paise: number;
      }>(
        `SELECT id, invoice_no, term_label, due_date::text,
                GREATEST(amount_paise + late_fee_paise - discount_paise - paid_paise, 0)::int AS balance_paise
         FROM fee_invoices
         WHERE school_id = $1
           AND student_id = $2
           AND status <> 'PAID'
           AND status <> 'CANCELLED'
           AND (status = 'OVERDUE' OR due_date < CURRENT_DATE)
           AND (amount_paise + late_fee_paise - discount_paise - paid_paise) > 0`,
        [schoolId, studentId]
      );

      if (overdueRes.rowCount && overdueRes.rowCount > 0) {
        const overdueAmountPaise = overdueRes.rows.reduce(
          (sum, inv) => sum + Number(inv.balance_paise),
          0
        );
        res.status(402).json({
          code: 'REPORT_CARD_FEE_LOCKED',
          error: 'REPORT_CARD_FEE_LOCKED: Report card access is locked due to overdue fee invoices',
          overdueAmountPaise,
          overdueInvoices: overdueRes.rows,
        });
        return;
      }
    }

    const marksRes = await query<{
      subject_name: string;
      subject_code: string | null;
      max_marks: string;
      marks_obtained: string;
      grade: string | null;
      remarks: string | null;
    }>(
      `SELECT subject_name, subject_code, max_marks::text, marks_obtained::text, grade, remarks
       FROM exam_subject_marks
       WHERE school_id = $1 AND student_id = $2 AND exam_term_id = $3
       ORDER BY subject_name ASC`,
      [schoolId, studentId, termId]
    );

    const holisticRes = await query<{
      domain: string;
      competency_code: string;
      proficiency_level: string;
      teacher_observation: string | null;
      peer_feedback: string | null;
      self_reflection: string | null;
    }>(
      `SELECT domain, competency_code, proficiency_level,
              teacher_observation, peer_feedback, self_reflection
       FROM nep_holistic_assessments
       WHERE school_id = $1 AND student_id = $2 AND exam_term_id = $3
       ORDER BY domain ASC, competency_code ASC`,
      [schoolId, studentId, termId]
    );

    const pdfBuffer = await generateNepReportCardPdf({
      schoolName: student.school_name,
      schoolAddress: student.school_address,
      board: student.board,
      affiliationNo: student.affiliation_no,
      primaryColor: student.primary_color,
      academicYear: term.academic_year || student.academic_year,
      termName: term.name,
      studentName: student.full_name,
      admissionNo: student.admission_no,
      rollNo: student.roll_no,
      className: student.class_name || 'Unassigned',
      dob: student.dob,
      parentName: student.parent_name,
      marks: marksRes.rows.map((m) => ({
        subjectName: m.subject_name,
        subjectCode: m.subject_code,
        maxMarks: Number(m.max_marks),
        marksObtained: Number(m.marks_obtained),
        grade: m.grade,
        remarks: m.remarks,
      })),
      holisticAssessments: holisticRes.rows.map((h) => ({
        domain: h.domain,
        competencyCode: h.competency_code,
        proficiencyLevel: h.proficiency_level,
        teacherObservation: h.teacher_observation,
        peerFeedback: h.peer_feedback,
        selfReflection: h.self_reflection,
      })),
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="HPC-${student.admission_no}-${term.name.replace(/\s+/g, '_')}.pdf"`
    );
    res.send(pdfBuffer);
}

/**
 * GET /api/exams/report-card/:studentId/:termId/pdf
 */
router.get(
  '/report-card/:studentId/:termId/pdf',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'TEACHER', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    await handleReportCardPdf(
      req,
      res,
      String(req.params.studentId || ''),
      String(req.params.termId || '')
    );
  }));

/**
 * GET /api/exams/:termId/students/:studentId/report-card.pdf
 */
router.get(
  '/:termId/students/:studentId/report-card.pdf',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'TEACHER', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    await handleReportCardPdf(
      req,
      res,
      String(req.params.studentId || ''),
      String(req.params.termId || '')
    );
  }));

export default router;
