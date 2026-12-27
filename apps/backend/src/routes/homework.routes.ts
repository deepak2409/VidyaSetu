import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { createPresignedUploadUrl } from '../services/s3Media.service';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);

const createHomeworkSchema = z.object({
  classId: z.string().uuid(),
  subject: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(4000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  attachmentUrls: z.array(z.string().trim().min(1)).optional(),
});

const acknowledgeSchema = z.object({
  studentId: z.string().uuid(),
  note: z.string().trim().max(500).optional(),
});

const presignSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(120),
  folder: z.enum(['homework', 'circulars', 'avatars']).default('homework'),
});

const createCircularSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000),
  targetAudience: z.enum(['ALL', 'PARENTS', 'TEACHERS', 'CLASS']).default('ALL'),
  targetClassId: z.string().uuid().optional(),
  attachmentUrl: z.string().trim().max(500).optional(),
  isPinned: z.boolean().default(false),
});

/**
 * POST /api/homework/media/presign
 */
router.post(
  '/media/presign',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = presignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid presign payload', details: parsed.error.flatten() });
      return;
    }

    const result = await createPresignedUploadUrl({
      schoolId,
      folder: parsed.data.folder,
      fileName: parsed.data.fileName,
      contentType: parsed.data.contentType,
    });

    res.json(result);
  }));

/**
 * GET /api/homework
 */
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const classId = typeof req.query.classId === 'string' ? req.query.classId : null;

  if (auth.role === 'PARENT') {
    const result = await query(
      `SELECT hp.*,
              c.display_name AS class_name,
              u.full_name AS teacher_name,
              st.id AS student_id,
              st.full_name AS student_name,
              (hpa.id IS NOT NULL) AS acknowledged,
              hpa.acknowledged_at
       FROM homework_posts hp
       INNER JOIN classes c ON c.id = hp.class_id AND c.school_id = hp.school_id
       INNER JOIN students st ON st.class_id = hp.class_id AND st.school_id = hp.school_id
       LEFT JOIN users u ON u.id = hp.teacher_id AND u.school_id = hp.school_id
       LEFT JOIN homework_parent_acknowledgements hpa
         ON hpa.homework_id = hp.id
        AND hpa.student_id = st.id
        AND hpa.school_id = hp.school_id
       WHERE hp.school_id = $1
         AND st.parent_user_id = $2
         AND ($3::uuid IS NULL OR hp.class_id = $3)
       ORDER BY hp.created_at DESC`,
      [schoolId, auth.userId, classId]
    );
    res.json({ homework: result.rows, count: result.rowCount });
    return;
  }

  const result = await query(
    `SELECT hp.*, c.display_name AS class_name, u.full_name AS teacher_name
     FROM homework_posts hp
     INNER JOIN classes c ON c.id = hp.class_id AND c.school_id = hp.school_id
     LEFT JOIN users u ON u.id = hp.teacher_id AND u.school_id = hp.school_id
     WHERE hp.school_id = $1
       AND ($2::uuid IS NULL OR hp.class_id = $2)
     ORDER BY hp.created_at DESC`,
    [schoolId, classId]
  );

  res.json({ homework: result.rows, count: result.rowCount });
}));

/**
 * POST /api/homework
 */
router.post(
  '/',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = createHomeworkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid homework payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const classCheck = await query<{ id: string }>(
      `SELECT id FROM classes WHERE id = $1 AND school_id = $2 LIMIT 1`,
      [d.classId, schoolId]
    );
    if (classCheck.rowCount === 0) {
      res.status(404).json({ error: 'Class not found in this school' });
      return;
    }

    const inserted = await query(
      `INSERT INTO homework_posts (
         school_id, class_id, teacher_id, subject, title, description, due_date, attachment_urls
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8::jsonb)
       RETURNING *`,
      [
        schoolId,
        d.classId,
        auth.userId,
        d.subject,
        d.title,
        d.description,
        d.dueDate ?? null,
        JSON.stringify(d.attachmentUrls || []),
      ]
    );

    res.status(201).json({ homework: inserted.rows[0] });
  }));

/**
 * POST /api/homework/:homeworkId/acknowledge
 */
router.post(
  '/:homeworkId/acknowledge',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const homeworkId = String(req.params.homeworkId || '');
    const parsed = acknowledgeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid acknowledgement payload', details: parsed.error.flatten() });
      return;
    }

    const parentFilter = auth.role === 'PARENT' ? auth.userId : null;
    const stCheck = await query<{ id: string }>(
      `SELECT st.id
       FROM students st
       INNER JOIN homework_posts hp ON hp.school_id = st.school_id AND hp.class_id = st.class_id
       WHERE hp.id = $1
         AND st.id = $2
         AND st.school_id = $3
         AND ($4::uuid IS NULL OR st.parent_user_id = $4)
       LIMIT 1`,
      [homeworkId, parsed.data.studentId, schoolId, parentFilter]
    );

    if (stCheck.rowCount === 0) {
      res.status(404).json({ error: 'Matching homework and student not found' });
      return;
    }

    const ack = await query(
      `INSERT INTO homework_parent_acknowledgements (
         school_id, homework_id, student_id, parent_user_id, note
       )
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (school_id, homework_id, student_id)
       DO UPDATE SET
         note = COALESCE(EXCLUDED.note, homework_parent_acknowledgements.note),
         acknowledged_at = NOW()
       RETURNING *`,
      [schoolId, homeworkId, parsed.data.studentId, auth.userId, parsed.data.note ?? null]
    );

    res.json({ acknowledgement: ack.rows[0] });
  }));

/**
 * GET /api/homework/circulars
 */
router.get('/circulars', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const result = await query(
    `SELECT sc.*, u.full_name AS published_by_name
     FROM school_circulars sc
     LEFT JOIN users u ON u.id = sc.published_by AND u.school_id = sc.school_id
     WHERE sc.school_id = $1
     ORDER BY sc.is_pinned DESC, sc.published_at DESC`,
    [schoolId]
  );

  res.json({ circulars: result.rows, count: result.rowCount });
}));

/**
 * POST /api/homework/circulars
 */
router.post(
  '/circulars',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = createCircularSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid circular payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const inserted = await query(
      `INSERT INTO school_circulars (
         school_id, title, body, target_audience, target_class_id,
         attachment_url, is_pinned, published_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        schoolId,
        d.title,
        d.body,
        d.targetAudience,
        d.targetClassId ?? null,
        d.attachmentUrl ?? null,
        d.isPinned,
        auth.userId,
      ]
    );

    res.status(201).json({ circular: inserted.rows[0] });
  }));

export default router;
