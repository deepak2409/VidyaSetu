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
 * GET /api/v1/student-portal/me
 * Protected by requireRoles('STUDENT').
 * Returns only the authenticated student's profile, weekly timetable, homework feed,
 * attendance percentage, and unlocked exam marks (never fee invoices or store checkout).
 */
router.get(
  '/me',
  requireRoles('STUDENT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const studentRes = await query<{
      id: string;
      admission_no: string;
      roll_no: string | null;
      full_name: string;
      class_id: string | null;
      class_name: string | null;
      gender: string | null;
      dob: string | null;
      blood_group: string | null;
      fee_lock_override: boolean;
      route_code: string | null;
      route_name: string | null;
      stop_name: string | null;
      school_slug: string;
      school_name: string;
      primary_color: string;
      secondary_color: string;
      board: string;
      academic_year: string;
    }>(
      `SELECT st.id, st.admission_no, st.roll_no, st.full_name, st.class_id,
              c.display_name AS class_name, st.gender, st.dob::text, st.blood_group,
              st.fee_lock_override,
              tr.route_code, tr.route_name, ts.stop_name,
              sc.slug AS school_slug, sc.name AS school_name,
              sc.primary_color, sc.secondary_color, sc.board, sc.academic_year
       FROM students st
       INNER JOIN schools sc ON sc.id = st.school_id
       LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
       LEFT JOIN transport_routes tr ON tr.id = st.transport_route_id AND tr.school_id = st.school_id
       LEFT JOIN transport_stops ts ON ts.id = st.transport_stop_id AND ts.school_id = st.school_id
       WHERE st.school_id = $1
         AND st.student_user_id = $2
         AND st.status = 'ACTIVE'
       LIMIT 1`,
      [schoolId, auth.userId]
    );

    if (studentRes.rowCount === 0) {
      res.status(404).json({ error: 'Student profile not linked to this user account' });
      return;
    }

    const st = studentRes.rows[0];

    const [timetableRes, homeworkRes, attendanceSummaryRes, attendanceLogRes, overdueCheckRes] =
      await Promise.all([
        st.class_id
          ? query(
              `SELECT ts.id, ts.day_of_week, ts.period_no, ts.start_time, ts.end_time,
                      ts.subject_name, u.full_name AS teacher_name,
                      sr.room_code, sr.name AS room_name
               FROM timetable_slots ts
               LEFT JOIN users u ON u.id = ts.teacher_id AND u.school_id = ts.school_id
               LEFT JOIN school_rooms sr ON sr.id = ts.room_id AND sr.school_id = ts.school_id
               WHERE ts.school_id = $1 AND ts.class_id = $2
               ORDER BY ts.day_of_week ASC, ts.period_no ASC`,
              [schoolId, st.class_id]
            )
          : Promise.resolve({ rows: [] }),
        st.class_id
          ? query(
              `SELECT hp.id, hp.subject, hp.title, hp.description, hp.due_date,
                      hp.attachment_urls, hp.created_at, u.full_name AS teacher_name
               FROM homework_posts hp
               LEFT JOIN users u ON u.id = hp.teacher_id AND u.school_id = hp.school_id
               WHERE hp.school_id = $1 AND hp.class_id = $2
               ORDER BY hp.created_at DESC
               LIMIT 20`,
              [schoolId, st.class_id]
            )
          : Promise.resolve({ rows: [] }),
        query<{
          present_days: string;
          absent_days: string;
          late_days: string;
          total_marked: string;
        }>(
          `SELECT
             COUNT(*) FILTER (WHERE status IN ('PRESENT', 'LATE'))::text AS present_days,
             COUNT(*) FILTER (WHERE status = 'ABSENT')::text AS absent_days,
             COUNT(*) FILTER (WHERE status = 'LATE')::text AS late_days,
             COUNT(*)::text AS total_marked
           FROM student_attendance
           WHERE school_id = $1 AND student_id = $2`,
          [schoolId, st.id]
        ),
        query(
          `SELECT attendance_date, status, remarks
           FROM student_attendance
           WHERE school_id = $1 AND student_id = $2
           ORDER BY attendance_date DESC
           LIMIT 15`,
          [schoolId, st.id]
        ),
        query<{ has_overdue: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM fee_invoices
             WHERE school_id = $1
               AND student_id = $2
               AND status NOT IN ('PAID', 'CANCELLED')
               AND (status = 'OVERDUE' OR due_date < CURRENT_DATE)
               AND (amount_paise + late_fee_paise - discount_paise - paid_paise) > 0
           ) AS has_overdue`,
          [schoolId, st.id]
        ),
      ]);

    const att = attendanceSummaryRes.rows[0];
    const presentDays = Number(att?.present_days || 0);
    const totalMarked = Number(att?.total_marked || 0);
    const attendancePct =
      totalMarked > 0 ? Math.round((presentDays / totalMarked) * 100) : 100;

    const hasOverdueFees =
      Boolean(overdueCheckRes.rows[0]?.has_overdue) && !st.fee_lock_override;

    let marks: unknown[] = [];
    if (!hasOverdueFees) {
      const marksRes = await query(
        `SELECT et.id AS term_id, et.name AS term_name, et.academic_year,
                esm.subject_name, esm.subject_code, esm.max_marks, esm.marks_obtained,
                esm.grade, esm.remarks
         FROM exam_subject_marks esm
         INNER JOIN exam_terms et ON et.id = esm.exam_term_id AND et.school_id = esm.school_id
         WHERE esm.school_id = $1
           AND esm.student_id = $2
           AND et.is_published = TRUE
         ORDER BY et.start_date DESC NULLS LAST, esm.subject_name ASC`,
        [schoolId, st.id]
      );
      marks = marksRes.rows;
    }

    res.json({
      school: {
        slug: st.school_slug,
        name: st.school_name,
        primaryColor: st.primary_color,
        secondaryColor: st.secondary_color,
        board: st.board,
        academicYear: st.academic_year,
      },
      student: {
        id: st.id,
        admissionNo: st.admission_no,
        rollNo: st.roll_no,
        fullName: st.full_name,
        classId: st.class_id,
        className: st.class_name,
        gender: st.gender,
        dob: st.dob,
        bloodGroup: st.blood_group,
        routeCode: st.route_code,
        routeName: st.route_name,
        stopName: st.stop_name,
      },
      attendance: {
        presentDays,
        absentDays: Number(att?.absent_days || 0),
        lateDays: Number(att?.late_days || 0),
        totalMarked,
        percentage: attendancePct,
        recent: attendanceLogRes.rows,
      },
      timetable: timetableRes.rows,
      homework: homeworkRes.rows,
      results: {
        marksLocked: hasOverdueFees,
        lockNotice: hasOverdueFees
          ? 'Term results are temporarily locked because school fees are overdue. Please ask your parent/guardian to complete fee clearance.'
          : null,
        marks,
      },
    });
  })
);

export default router;
