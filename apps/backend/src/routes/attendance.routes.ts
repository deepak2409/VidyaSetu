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

const markAttendanceSchema = z.object({
  classId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z
    .array(
      z.object({
        studentId: z.string().uuid(),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'EXCUSED']),
        remarks: z.string().trim().max(300).optional(),
      })
    )
    .min(1),
});

interface AbsentAlertTarget {
  attendanceId: string;
  studentName: string;
  parentPhone: string;
  schoolName: string;
  whatsappPhoneNumberId: string | null;
  attendanceDate: string;
}

function normalizeIndianWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

/**
 * Fires async Meta WhatsApp Cloud API utility template alerts for ABSENT students.
 * Runs completely non-blocking after the attendance DB transaction commits.
 */
function dispatchWhatsAppAbsenceAlerts(schoolId: string, targets: AbsentAlertTarget[]): void {
  if (targets.length === 0) return;

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const apiBase = process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v21.0';
  const defaultPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const templateName = process.env.WHATSAPP_ABSENCE_TEMPLATE || 'student_absence_alert';

  setImmediate(async () => {
    for (const target of targets) {
      const phoneNumberId = target.whatsappPhoneNumberId || defaultPhoneNumberId;
      if (!accessToken || !phoneNumberId) {
        console.info(
          `[whatsapp] Skipping absence alert for ${target.studentName} (${target.parentPhone}): Meta Cloud API credentials not configured`
        );
        continue;
      }

      try {
        const endpoint = `${apiBase.replace(/\/$/, '')}/${phoneNumberId}/messages`;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normalizeIndianWhatsAppPhone(target.parentPhone),
            type: 'template',
            template: {
              name: templateName,
              language: { code: 'en' },
              components: [
                {
                  type: 'body',
                  parameters: [
                    { type: 'text', text: target.studentName },
                    { type: 'text', text: target.attendanceDate },
                    { type: 'text', text: target.schoolName },
                  ],
                },
              ],
            },
          }),
        });

        if (!response.ok) {
          const errBody = await response.text();
          console.error(
            `[whatsapp] Cloud API returned ${response.status} for ${target.studentName}: ${errBody}`
          );
          continue;
        }

        const data = (await response.json()) as { messages?: Array<{ id?: string }> };
        const messageId = data.messages?.[0]?.id || null;

        await query(
          `UPDATE student_attendance
           SET whatsapp_alert_sent = TRUE,
               whatsapp_message_id = $1,
               updated_at = NOW()
           WHERE id = $2 AND school_id = $3`,
          [messageId, target.attendanceId, schoolId]
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[whatsapp] Failed sending absence alert for ${target.studentName}:`, msg);
      }
    }
  });
}

/**
 * GET /api/attendance
 * Lists student attendance strictly scoped to JWT schoolId (and parent's children if role === PARENT).
 */
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const classId = typeof req.query.classId === 'string' ? req.query.classId : null;
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : null;
  const date = typeof req.query.date === 'string' ? req.query.date : null;
  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

  const result = await query(
    `SELECT sa.id, sa.student_id, st.full_name AS student_name, st.admission_no,
            sa.class_id, c.display_name AS class_name,
            sa.attendance_date, sa.status, sa.remarks,
            sa.whatsapp_alert_sent, sa.whatsapp_message_id,
            sa.marked_by, sa.updated_at
     FROM student_attendance sa
     INNER JOIN students st ON st.id = sa.student_id AND st.school_id = sa.school_id
     INNER JOIN classes c ON c.id = sa.class_id AND c.school_id = sa.school_id
     WHERE sa.school_id = $1
       AND ($2::uuid IS NULL OR st.parent_user_id = $2)
       AND ($3::uuid IS NULL OR sa.class_id = $3)
       AND ($4::uuid IS NULL OR sa.student_id = $4)
       AND ($5::date IS NULL OR sa.attendance_date = $5::date)
     ORDER BY sa.attendance_date DESC, st.full_name ASC`,
    [schoolId, parentFilter, classId, studentId, date]
  );

  res.json({ attendance: result.rows, count: result.rowCount });
}));

/**
 * POST /api/attendance/mark
 * Marks class attendance and dispatches async Meta WhatsApp Cloud API utility alerts for ABSENT students.
 */
router.post(
  '/mark',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = markAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid attendance payload', details: parsed.error.flatten() });
      return;
    }

    const { classId, date, records } = parsed.data;

    const { savedRows, absentTargets } = await withTransaction(async (client) => {
      const schoolRes = await client.query<{
        id: string;
        name: string;
        whatsapp_phone_number_id: string | null;
      }>(
        `SELECT sc.id, sc.name, sc.whatsapp_phone_number_id
         FROM schools sc
         INNER JOIN classes c ON c.school_id = sc.id
         WHERE sc.id = $1 AND c.id = $2
         LIMIT 1`,
        [schoolId, classId]
      );

      if (schoolRes.rowCount === 0) {
        throw Object.assign(new Error('Class not found in this school'), { statusCode: 404 });
      }

      const school = schoolRes.rows[0];
      const studentIds = records.map((r) => r.studentId);

      const studentsRes = await client.query<{
        id: string;
        full_name: string;
        parent_phone: string;
      }>(
        `SELECT id, full_name, parent_phone
         FROM students
         WHERE school_id = $1 AND id = ANY($2::uuid[])`,
        [schoolId, studentIds]
      );

      const studentMap = new Map(studentsRes.rows.map((s) => [s.id, s]));
      if (studentMap.size !== new Set(studentIds).size) {
        throw Object.assign(new Error('One or more students do not belong to this school'), {
          statusCode: 400,
        });
      }

      const upsertedRows = [];
      const alerts: AbsentAlertTarget[] = [];

      for (const rec of records) {
        const resRow = await client.query<{
          id: string;
          student_id: string;
          status: string;
          whatsapp_alert_sent: boolean;
        }>(
          `INSERT INTO student_attendance (
             school_id, student_id, class_id, attendance_date, status, remarks, marked_by
           )
           VALUES ($1, $2, $3, $4::date, $5, $6, $7)
           ON CONFLICT (school_id, student_id, attendance_date)
           DO UPDATE SET
             class_id = EXCLUDED.class_id,
             status = EXCLUDED.status,
             remarks = COALESCE(EXCLUDED.remarks, student_attendance.remarks),
             marked_by = EXCLUDED.marked_by,
             updated_at = NOW()
           RETURNING id, student_id, status, whatsapp_alert_sent`,
          [schoolId, rec.studentId, classId, date, rec.status, rec.remarks ?? null, auth.userId]
        );

        const row = resRow.rows[0];
        upsertedRows.push(row);

        if (row.status === 'ABSENT' && !row.whatsapp_alert_sent) {
          const student = studentMap.get(rec.studentId)!;
          alerts.push({
            attendanceId: row.id,
            studentName: student.full_name,
            parentPhone: student.parent_phone,
            schoolName: school.name,
            whatsappPhoneNumberId: school.whatsapp_phone_number_id,
            attendanceDate: date,
          });
        }
      }

      return { savedRows: upsertedRows, absentTargets: alerts };
    });

    dispatchWhatsAppAbsenceAlerts(schoolId, absentTargets);

    res.json({
      date,
      classId,
      markedCount: savedRows.length,
      absentAlertsQueued: absentTargets.length,
      records: savedRows,
    });
  }));

export default router;
