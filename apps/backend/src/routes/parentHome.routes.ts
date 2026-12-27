import { Request, Response, Router } from 'express';
import { query } from '../config/db';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);

/**
 * GET /api/parent/home
 * Aggregated parent dashboard across siblings (fees, attendance, homework, Term 1 marks, transport, circulars).
 */
router.get(
  '/home',
  requireRoles('PARENT', 'SCHOOL_ADMIN', 'SUPER_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const targetParentId =
      auth.role === 'PARENT'
        ? auth.userId
        : typeof req.query.parentUserId === 'string'
        ? req.query.parentUserId
        : auth.userId;

    const schoolRes = await query(
      `SELECT id, slug, name, short_name, primary_color, secondary_color, logo_url, academic_year
       FROM schools WHERE id = $1 LIMIT 1`,
      [schoolId]
    );

    const childrenRes = await query<{
      id: string;
      admission_no: string;
      roll_no: string | null;
      full_name: string;
      class_id: string | null;
      class_name: string | null;
      fee_lock_override: boolean;
      transport_route_id: string | null;
      route_code: string | null;
      route_name: string | null;
      stop_name: string | null;
    }>(
      `SELECT st.id, st.admission_no, st.roll_no, st.full_name,
              st.class_id, c.display_name AS class_name,
              st.fee_lock_override, st.transport_route_id,
              tr.route_code, tr.route_name, ts.stop_name
       FROM students st
       LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
       LEFT JOIN transport_routes tr ON tr.id = st.transport_route_id AND tr.school_id = st.school_id
       LEFT JOIN transport_stops ts ON ts.id = st.transport_stop_id AND ts.school_id = st.school_id
       WHERE st.school_id = $1
         AND st.parent_user_id = $2
         AND st.status = 'ACTIVE'
       ORDER BY st.full_name ASC`,
      [schoolId, targetParentId]
    );

    const children = [];
    for (const child of childrenRes.rows) {
      const [feeRes, attendanceRes, marksRes, hwRes] = await Promise.all([
        query(
          `SELECT id, invoice_no, term_label, description,
                  amount_paise, late_fee_paise, discount_paise, paid_paise,
                  GREATEST(amount_paise + late_fee_paise - discount_paise - paid_paise, 0) AS balance_paise,
                  due_date, status
           FROM fee_invoices
           WHERE school_id = $1 AND student_id = $2 AND status <> 'CANCELLED'
           ORDER BY due_date DESC`,
          [schoolId, child.id]
        ),
        query<{
          present_count: string;
          absent_count: string;
          total_marked: string;
          today_status: string | null;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE status IN ('PRESENT', 'LATE'))::text AS present_count,
             COUNT(*) FILTER (WHERE status = 'ABSENT')::text AS absent_count,
             COUNT(*)::text AS total_marked,
             MAX(status) FILTER (WHERE attendance_date = CURRENT_DATE) AS today_status
           FROM student_attendance
           WHERE school_id = $1 AND student_id = $2`,
          [schoolId, child.id]
        ),
        query(
          `SELECT et.id AS term_id, et.name AS term_name, esm.subject_name,
                  esm.max_marks, esm.marks_obtained, esm.grade
           FROM exam_subject_marks esm
           INNER JOIN exam_terms et ON et.id = esm.exam_term_id AND et.school_id = esm.school_id
           WHERE esm.school_id = $1 AND esm.student_id = $2 AND et.is_published = TRUE
           ORDER BY et.start_date DESC NULLS LAST, esm.subject_name ASC`,
          [schoolId, child.id]
        ),
        child.class_id
          ? query<{ unacknowledged_count: string }>(
              `SELECT COUNT(*)::text AS unacknowledged_count
               FROM homework_posts hp
               LEFT JOIN homework_parent_acknowledgements hpa
                 ON hpa.homework_id = hp.id
                AND hpa.student_id = $2
                AND hpa.school_id = hp.school_id
               WHERE hp.school_id = $1 AND hp.class_id = $3 AND hpa.id IS NULL`,
              [schoolId, child.id, child.class_id]
            )
          : Promise.resolve({ rows: [{ unacknowledged_count: '0' }] }),
      ]);

      const pendingPaise = feeRes.rows
        .filter((f) => f.status !== 'PAID')
        .reduce((acc, f) => acc + Number(f.balance_paise), 0);
      const overduePaise = feeRes.rows
        .filter((f) => f.status === 'OVERDUE')
        .reduce((acc, f) => acc + Number(f.balance_paise), 0);

      const att = attendanceRes.rows[0];
      children.push({
        ...child,
        fees: {
          pendingPaise,
          overduePaise,
          invoices: feeRes.rows,
        },
        attendance: {
          presentDays: Number(att?.present_count || 0),
          absentDays: Number(att?.absent_count || 0),
          totalMarked: Number(att?.total_marked || 0),
          todayStatus: att?.today_status ?? null,
        },
        recentMarks: marksRes.rows,
        unacknowledgedHomeworkCount: Number(hwRes.rows[0]?.unacknowledged_count || 0),
      });
    }

    const routeIds = Array.from(
      new Set(
        childrenRes.rows
          .map((c) => c.transport_route_id)
          .filter((id): id is string => Boolean(id))
      )
    );

    const [circularsRes, activeTripsRes] = await Promise.all([
      query(
        `SELECT id, title, body, target_audience, is_pinned, published_at
         FROM school_circulars
         WHERE school_id = $1
           AND target_audience IN ('ALL', 'PARENTS')
         ORDER BY is_pinned DESC, published_at DESC
         LIMIT 5`,
        [schoolId]
      ),
      routeIds.length > 0
        ? query(
            `SELECT tt.id, tt.route_id, tr.route_code, tr.route_name,
                    tt.direction, tt.status, tt.last_latitude, tt.last_longitude, tt.started_at
             FROM transport_trips tt
             INNER JOIN transport_routes tr ON tr.id = tt.route_id AND tr.school_id = tt.school_id
             WHERE tt.school_id = $1
               AND tt.route_id = ANY($2::uuid[])
               AND tt.trip_date = CURRENT_DATE`,
            [schoolId, routeIds]
          )
        : Promise.resolve({ rows: [] }),
    ]);

    res.json({
      school: schoolRes.rows[0] || null,
      children,
      circulars: circularsRes.rows,
      transportTripsToday: activeTripsRes.rows,
    });
  }));

export default router;
