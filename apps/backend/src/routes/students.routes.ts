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

const createStudentSchema = z.object({
  admissionNo: z.string().trim().min(1).max(50),
  rollNo: z.string().trim().max(30).optional(),
  fullName: z.string().trim().min(1).max(150),
  classId: z.string().uuid().optional(),
  grade: z.string().trim().max(20).optional(),
  section: z.string().trim().max(20).optional(),
  parentName: z.string().trim().max(150).optional(),
  parentPhone: z.string().trim().min(8).max(20),
  gender: z.enum(['M', 'F', 'O']).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  bloodGroup: z.string().trim().max(10).optional(),
  address: z.string().trim().max(500).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'TC_ISSUED', 'ALUMNI']).optional(),
});

const csvRowSchema = z.object({
  admission_no: z.string().trim().min(1),
  full_name: z.string().trim().min(1),
  parent_phone: z.string().trim().min(8),
  grade: z.string().trim().optional(),
  section: z.string().trim().optional(),
  roll_no: z.string().trim().optional(),
  parent_name: z.string().trim().optional(),
  gender: z.enum(['M', 'F', 'O']).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  blood_group: z.string().trim().optional(),
  address: z.string().trim().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'TC_ISSUED', 'ALUMNI']).optional(),
});

/**
 * RFC-4180 CSV parser supporting quoted fields, escaped double-quotes, and CRLF/LF newlines.
 */
function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentField = '';
  let currentRow: string[] = [];
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      const value = cells[idx] ?? '';
      if (value !== '') {
        record[header] = value;
      }
    });
    return record;
  });
}

/**
 * GET /api/students
 * Lists students strictly scoped to the JWT's schoolId (and parent_user_id for PARENT role).
 */
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const classId = typeof req.query.classId === 'string' ? req.query.classId : null;
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : null;
  const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
  const offset = Math.max(Number(req.query.offset || 0), 0);

  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;
  const studentSelfFilter = auth.role === 'STUDENT' ? auth.userId : null;

  const result = await query(
    `SELECT st.id, st.admission_no, st.roll_no, st.full_name, st.class_id,
            c.grade, c.section, c.display_name AS class_name,
            st.parent_user_id, st.parent_name, st.parent_phone,
            st.gender, st.dob, st.blood_group, st.address,
            st.transport_route_id, tr.route_code,
            st.status, st.created_at
     FROM students st
     LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
     LEFT JOIN transport_routes tr ON tr.id = st.transport_route_id AND tr.school_id = st.school_id
     WHERE st.school_id = $1
       AND ($2::uuid IS NULL OR st.parent_user_id = $2)
       AND ($8::uuid IS NULL OR st.student_user_id = $8)
       AND ($3::uuid IS NULL OR st.class_id = $3)
       AND ($4::text IS NULL OR st.status = $4)
       AND ($5::text IS NULL OR st.full_name ILIKE '%' || $5 || '%' OR st.admission_no ILIKE '%' || $5 || '%')
     ORDER BY c.grade ASC NULLS LAST, c.section ASC NULLS LAST, st.full_name ASC
     LIMIT $6 OFFSET $7`,
    [schoolId, parentFilter, classId, status, search, limit, offset, studentSelfFilter]
  );

  res.json({ students: result.rows, count: result.rowCount });
}));

/**
 * GET /api/students/:id
 */
router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const studentId = String(req.params.id || '');
  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;
  const studentSelfFilter = auth.role === 'STUDENT' ? auth.userId : null;

  const result = await query(
    `SELECT st.*, c.grade, c.section, c.display_name AS class_name,
            tr.route_code, tr.route_name
     FROM students st
     LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
     LEFT JOIN transport_routes tr ON tr.id = st.transport_route_id AND tr.school_id = st.school_id
     WHERE st.id = $1
       AND st.school_id = $2
       AND ($3::uuid IS NULL OR st.parent_user_id = $3)
       AND ($4::uuid IS NULL OR st.student_user_id = $4)
     LIMIT 1`,
    [studentId, schoolId, parentFilter, studentSelfFilter]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  res.json({ student: result.rows[0] });
}));

/**
 * POST /api/students
 * Upserts a single student by (school_id, admission_no).
 */
router.post(
  '/',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = createStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid student payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const saved = await withTransaction(async (client) => {
      let resolvedClassId = data.classId ?? null;
      if (!resolvedClassId && data.grade && data.section) {
        const displayName = `Class ${data.grade}-${data.section}`;
        const clsRes = await client.query<{ id: string }>(
          `INSERT INTO classes (school_id, grade, section, display_name)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (school_id, academic_year, grade, section)
           DO UPDATE SET display_name = EXCLUDED.display_name
           RETURNING id`,
          [schoolId, data.grade, data.section, displayName]
        );
        resolvedClassId = clsRes.rows[0].id;
      }

      const parentRes = await client.query<{ id: string }>(
        `SELECT id FROM users
         WHERE school_id = $1 AND phone = $2 AND role = 'PARENT'
         LIMIT 1`,
        [schoolId, data.parentPhone]
      );
      const parentUserId = parentRes.rows[0]?.id ?? null;

      const upsertRes = await client.query(
        `INSERT INTO students (
           school_id, admission_no, roll_no, full_name, class_id,
           parent_user_id, parent_name, parent_phone, gender, dob,
           blood_group, address, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (school_id, admission_no)
         DO UPDATE SET
           roll_no = COALESCE(EXCLUDED.roll_no, students.roll_no),
           full_name = EXCLUDED.full_name,
           class_id = COALESCE(EXCLUDED.class_id, students.class_id),
           parent_user_id = COALESCE(EXCLUDED.parent_user_id, students.parent_user_id),
           parent_name = COALESCE(EXCLUDED.parent_name, students.parent_name),
           parent_phone = EXCLUDED.parent_phone,
           gender = COALESCE(EXCLUDED.gender, students.gender),
           dob = COALESCE(EXCLUDED.dob, students.dob),
           blood_group = COALESCE(EXCLUDED.blood_group, students.blood_group),
           address = COALESCE(EXCLUDED.address, students.address),
           status = EXCLUDED.status,
           updated_at = NOW()
         RETURNING *`,
        [
          schoolId,
          data.admissionNo,
          data.rollNo ?? null,
          data.fullName,
          resolvedClassId,
          parentUserId,
          data.parentName ?? null,
          data.parentPhone,
          data.gender ?? null,
          data.dob ?? null,
          data.bloodGroup ?? null,
          data.address ?? null,
          data.status ?? 'ACTIVE',
        ]
      );

      return upsertRes.rows[0];
    });

    res.status(201).json({ student: saved });
  }));

/**
 * POST /api/students/bulk-csv
 * Bulk CSV upsert of students strictly scoped to JWT schoolId.
 * Accepts either text/csv raw body or JSON `{ csv: "..." }`.
 */
router.post(
  '/bulk-csv',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const csvText =
      typeof req.body === 'string'
        ? req.body
        : typeof req.body?.csv === 'string'
        ? req.body.csv
        : '';

    if (!csvText.trim()) {
      res.status(400).json({ error: 'CSV content is required (text/csv or JSON { csv })' });
      return;
    }

    const rawRecords = parseCsvRecords(csvText);
    if (rawRecords.length === 0) {
      res.status(400).json({ error: 'CSV must include a header row and at least one data row' });
      return;
    }

    const errors: Array<{ row: number; message: string }> = [];
    let createdCount = 0;
    let updatedCount = 0;

    await withTransaction(async (client) => {
      const classCache = new Map<string, string>();

      for (let idx = 0; idx < rawRecords.length; idx++) {
        const lineNumber = idx + 2;
        const parsedRow = csvRowSchema.safeParse(rawRecords[idx]);
        if (!parsedRow.success) {
          errors.push({
            row: lineNumber,
            message: parsedRow.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          });
          continue;
        }

        const r = parsedRow.data;
        let classId: string | null = null;
        if (r.grade && r.section) {
          const key = `${r.grade}:${r.section}`;
          if (classCache.has(key)) {
            classId = classCache.get(key)!;
          } else {
            const displayName = `Class ${r.grade}-${r.section}`;
            const clsRes = await client.query<{ id: string }>(
              `INSERT INTO classes (school_id, grade, section, display_name)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (school_id, academic_year, grade, section)
               DO UPDATE SET display_name = EXCLUDED.display_name
               RETURNING id`,
              [schoolId, r.grade, r.section, displayName]
            );
            classId = clsRes.rows[0].id;
            classCache.set(key, classId);
          }
        }

        const parentRes = await client.query<{ id: string }>(
          `SELECT id FROM users
           WHERE school_id = $1 AND phone = $2 AND role = 'PARENT'
           LIMIT 1`,
          [schoolId, r.parent_phone]
        );
        const parentUserId = parentRes.rows[0]?.id ?? null;

        const upsertRes = await client.query<{ inserted: boolean }>(
          `INSERT INTO students (
             school_id, admission_no, roll_no, full_name, class_id,
             parent_user_id, parent_name, parent_phone, gender, dob,
             blood_group, address, status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (school_id, admission_no)
           DO UPDATE SET
             roll_no = COALESCE(EXCLUDED.roll_no, students.roll_no),
             full_name = EXCLUDED.full_name,
             class_id = COALESCE(EXCLUDED.class_id, students.class_id),
             parent_user_id = COALESCE(EXCLUDED.parent_user_id, students.parent_user_id),
             parent_name = COALESCE(EXCLUDED.parent_name, students.parent_name),
             parent_phone = EXCLUDED.parent_phone,
             gender = COALESCE(EXCLUDED.gender, students.gender),
             dob = COALESCE(EXCLUDED.dob, students.dob),
             blood_group = COALESCE(EXCLUDED.blood_group, students.blood_group),
             address = COALESCE(EXCLUDED.address, students.address),
             status = EXCLUDED.status,
             updated_at = NOW()
           RETURNING (xmax = 0) AS inserted`,
          [
            schoolId,
            r.admission_no,
            r.roll_no ?? null,
            r.full_name,
            classId,
            parentUserId,
            r.parent_name ?? null,
            r.parent_phone,
            r.gender ?? null,
            r.dob ?? null,
            r.blood_group ?? null,
            r.address ?? null,
            r.status ?? 'ACTIVE',
          ]
        );

        if (upsertRes.rows[0]?.inserted) {
          createdCount++;
        } else {
          updatedCount++;
        }
      }
    });

    res.status(errors.length > 0 && createdCount + updatedCount === 0 ? 400 : 200).json({
      processed: rawRecords.length,
      created: createdCount,
      updated: updatedCount,
      failed: errors.length,
      errors,
    });
  }));

export default router;
