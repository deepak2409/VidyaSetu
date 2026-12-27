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

const createRoomSchema = z.object({
  roomCode: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(100),
  building: z.string().trim().max(80).optional(),
  floor: z.string().trim().max(40).optional(),
  roomType: z
    .enum(['CLASSROOM', 'LAB', 'LIBRARY', 'AUDITORIUM', 'SPORTS'])
    .default('CLASSROOM'),
  capacity: z.number().int().positive().default(40),
});

const upsertSlotSchema = z.object({
  classId: z.string().uuid(),
  roomId: z.string().uuid().optional().nullable(),
  teacherId: z.string().uuid().optional().nullable(),
  dayOfWeek: z.number().int().min(1).max(7),
  periodNo: z.number().int().min(1).max(12),
  startTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  endTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  subjectName: z.string().trim().min(1).max(100),
});

const staffAttendanceSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  records: z
    .array(
      z.object({
        staffUserId: z.string().uuid(),
        status: z.enum(['PRESENT', 'ABSENT', 'ON_LEAVE', 'HALF_DAY', 'LATE']),
        remarks: z.string().trim().max(300).optional(),
      })
    )
    .min(1),
});

const assignSubstitutionSchema = z.object({
  substitutionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timetableSlotId: z.string().uuid(),
  absentTeacherId: z.string().uuid(),
  substituteTeacherId: z.string().uuid(),
  notes: z.string().trim().max(300).optional(),
});

/**
 * GET /api/timetable/rooms
 */
router.get('/rooms', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const result = await query(
    `SELECT * FROM school_rooms WHERE school_id = $1 ORDER BY room_code ASC`,
    [schoolId]
  );
  res.json({ rooms: result.rows, count: result.rowCount });
}));

/**
 * POST /api/timetable/rooms
 */
router.post(
  '/rooms',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const result = await query(
      `INSERT INTO school_rooms (
         school_id, room_code, name, building, floor, room_type, capacity
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (school_id, room_code)
       DO UPDATE SET
         name = EXCLUDED.name,
         building = COALESCE(EXCLUDED.building, school_rooms.building),
         floor = COALESCE(EXCLUDED.floor, school_rooms.floor),
         room_type = EXCLUDED.room_type,
         capacity = EXCLUDED.capacity
       RETURNING *`,
      [
        schoolId,
        d.roomCode,
        d.name,
        d.building ?? null,
        d.floor ?? null,
        d.roomType,
        d.capacity,
      ]
    );

    res.status(201).json({ room: result.rows[0] });
  }));

/**
 * GET /api/timetable/slots
 */
router.get('/slots', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const classId = typeof req.query.classId === 'string' ? req.query.classId : null;
  const teacherId = typeof req.query.teacherId === 'string' ? req.query.teacherId : null;
  const dayOfWeek = req.query.dayOfWeek ? Number(req.query.dayOfWeek) : null;

  const result = await query(
    `SELECT ts.*,
            c.display_name AS class_name,
            u.full_name AS teacher_name,
            sr.room_code, sr.name AS room_name
     FROM timetable_slots ts
     INNER JOIN classes c ON c.id = ts.class_id AND c.school_id = ts.school_id
     LEFT JOIN users u ON u.id = ts.teacher_id AND u.school_id = ts.school_id
     LEFT JOIN school_rooms sr ON sr.id = ts.room_id AND sr.school_id = ts.school_id
     WHERE ts.school_id = $1
       AND ($2::uuid IS NULL OR ts.class_id = $2)
       AND ($3::uuid IS NULL OR ts.teacher_id = $3)
       AND ($4::smallint IS NULL OR ts.day_of_week = $4)
     ORDER BY ts.day_of_week ASC, ts.period_no ASC`,
    [schoolId, classId, teacherId, dayOfWeek]
  );

  res.json({ slots: result.rows, count: result.rowCount });
}));

/**
 * POST /api/timetable/slots
 * Conflict-checked slot upsert verifying teacher & room availability at (dayOfWeek, periodNo).
 */
router.post(
  '/slots',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = upsertSlotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid timetable slot payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;

    const slot = await withTransaction(async (client) => {
      const classRes = await client.query<{ id: string }>(
        `SELECT id FROM classes WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [d.classId, schoolId]
      );
      if (classRes.rowCount === 0) {
        throw Object.assign(new Error('Class not found in this school'), { statusCode: 404 });
      }

      if (d.teacherId) {
        const teacherRes = await client.query<{ id: string }>(
          `SELECT id FROM users
           WHERE id = $1 AND school_id = $2 AND role = 'TEACHER' AND is_active = TRUE
           LIMIT 1`,
          [d.teacherId, schoolId]
        );
        if (teacherRes.rowCount === 0) {
          throw Object.assign(new Error('Active teacher not found in this school'), {
            statusCode: 404,
          });
        }

        const teacherConflict = await client.query<{
          class_name: string;
          subject_name: string;
        }>(
          `SELECT c.display_name AS class_name, ts.subject_name
           FROM timetable_slots ts
           INNER JOIN classes c ON c.id = ts.class_id AND c.school_id = ts.school_id
           WHERE ts.school_id = $1
             AND ts.teacher_id = $2
             AND ts.day_of_week = $3
             AND ts.period_no = $4
             AND ts.class_id <> $5
           LIMIT 1`,
          [schoolId, d.teacherId, d.dayOfWeek, d.periodNo, d.classId]
        );

        if (teacherConflict.rowCount && teacherConflict.rowCount > 0) {
          const c = teacherConflict.rows[0];
          throw Object.assign(
            new Error(
              `Teacher conflict: already assigned to ${c.class_name} (${c.subject_name}) in period ${d.periodNo}`
            ),
            { statusCode: 409 }
          );
        }
      }

      if (d.roomId) {
        const roomRes = await client.query<{ id: string }>(
          `SELECT id FROM school_rooms WHERE id = $1 AND school_id = $2 LIMIT 1`,
          [d.roomId, schoolId]
        );
        if (roomRes.rowCount === 0) {
          throw Object.assign(new Error('Room not found in this school'), { statusCode: 404 });
        }

        const roomConflict = await client.query<{ class_name: string }>(
          `SELECT c.display_name AS class_name
           FROM timetable_slots ts
           INNER JOIN classes c ON c.id = ts.class_id AND c.school_id = ts.school_id
           WHERE ts.school_id = $1
             AND ts.room_id = $2
             AND ts.day_of_week = $3
             AND ts.period_no = $4
             AND ts.class_id <> $5
           LIMIT 1`,
          [schoolId, d.roomId, d.dayOfWeek, d.periodNo, d.classId]
        );

        if (roomConflict.rowCount && roomConflict.rowCount > 0) {
          throw Object.assign(
            new Error(
              `Room conflict: already booked for ${roomConflict.rows[0].class_name} in period ${d.periodNo}`
            ),
            { statusCode: 409 }
          );
        }
      }

      const upserted = await client.query(
        `INSERT INTO timetable_slots (
           school_id, class_id, room_id, teacher_id,
           day_of_week, period_no, start_time, end_time, subject_name
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::time, $8::time, $9)
         ON CONFLICT (school_id, class_id, day_of_week, period_no)
         DO UPDATE SET
           room_id = EXCLUDED.room_id,
           teacher_id = EXCLUDED.teacher_id,
           start_time = EXCLUDED.start_time,
           end_time = EXCLUDED.end_time,
           subject_name = EXCLUDED.subject_name
         RETURNING *`,
        [
          schoolId,
          d.classId,
          d.roomId ?? null,
          d.teacherId ?? null,
          d.dayOfWeek,
          d.periodNo,
          d.startTime,
          d.endTime,
          d.subjectName,
        ]
      );

      return upserted.rows[0];
    });

    res.status(201).json({ slot });
  }));

/**
 * POST /api/timetable/staff-attendance
 */
router.post(
  '/staff-attendance',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = staffAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid staff attendance payload', details: parsed.error.flatten() });
      return;
    }

    const { date, records } = parsed.data;
    const saved = await withTransaction(async (client) => {
      const out = [];
      for (const rec of records) {
        const resRow = await client.query(
          `INSERT INTO staff_daily_attendance (
             school_id, staff_user_id, attendance_date, status, remarks, marked_by
           )
           VALUES ($1, $2, $3::date, $4, $5, $6)
           ON CONFLICT (school_id, staff_user_id, attendance_date)
           DO UPDATE SET
             status = EXCLUDED.status,
             remarks = COALESCE(EXCLUDED.remarks, staff_daily_attendance.remarks),
             marked_by = EXCLUDED.marked_by
           RETURNING *`,
          [schoolId, rec.staffUserId, date, rec.status, rec.remarks ?? null, auth.userId]
        );
        out.push(resRow.rows[0]);
      }
      return out;
    });

    res.json({ date, markedCount: saved.length, records: saved });
  }));

/**
 * GET /api/timetable/substitutions/candidates?date=YYYY-MM-DD&timetableSlotId=...
 * Scores and ranks free teachers for morning substitution allocation.
 */
router.get(
  '/substitutions/candidates',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const timetableSlotId =
      typeof req.query.timetableSlotId === 'string' ? req.query.timetableSlotId : '';

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !timetableSlotId) {
      res.status(400).json({ error: 'Query params date (YYYY-MM-DD) and timetableSlotId are required' });
      return;
    }

    const slotRes = await query<{
      id: string;
      day_of_week: number;
      period_no: number;
      subject_name: string;
      teacher_id: string | null;
      class_name: string;
    }>(
      `SELECT ts.id, ts.day_of_week, ts.period_no, ts.subject_name, ts.teacher_id,
              c.display_name AS class_name
       FROM timetable_slots ts
       INNER JOIN classes c ON c.id = ts.class_id AND c.school_id = ts.school_id
       WHERE ts.id = $1 AND ts.school_id = $2
       LIMIT 1`,
      [timetableSlotId, schoolId]
    );

    if (slotRes.rowCount === 0) {
      res.status(404).json({ error: 'Timetable slot not found' });
      return;
    }
    const slot = slotRes.rows[0];

    const teachersRes = await query<{
      teacher_id: string;
      full_name: string;
      designation: string | null;
      attendance_status: string | null;
      busy_this_period: boolean;
      busy_substitution_this_period: boolean;
      periods_today: string;
      substitutions_today: string;
      teaches_subject: boolean;
    }>(
      `SELECT u.id AS teacher_id,
              u.full_name,
              u.designation,
              sda.status AS attendance_status,
              EXISTS (
                SELECT 1 FROM timetable_slots ts2
                WHERE ts2.school_id = $1
                  AND ts2.teacher_id = u.id
                  AND ts2.day_of_week = $2
                  AND ts2.period_no = $3
              ) AS busy_this_period,
              EXISTS (
                SELECT 1 FROM daily_substitutions ds
                INNER JOIN timetable_slots ts3 ON ts3.id = ds.timetable_slot_id AND ts3.school_id = ds.school_id
                WHERE ds.school_id = $1
                  AND ds.substitution_date = $4::date
                  AND ds.substitute_teacher_id = u.id
                  AND ds.status <> 'CANCELLED'
                  AND ts3.period_no = $3
              ) AS busy_substitution_this_period,
              (
                SELECT COUNT(*)::text FROM timetable_slots ts4
                WHERE ts4.school_id = $1
                  AND ts4.teacher_id = u.id
                  AND ts4.day_of_week = $2
              ) AS periods_today,
              (
                SELECT COUNT(*)::text FROM daily_substitutions ds2
                WHERE ds2.school_id = $1
                  AND ds2.substitution_date = $4::date
                  AND ds2.substitute_teacher_id = u.id
                  AND ds2.status <> 'CANCELLED'
              ) AS substitutions_today,
              EXISTS (
                SELECT 1 FROM timetable_slots ts5
                WHERE ts5.school_id = $1
                  AND ts5.teacher_id = u.id
                  AND LOWER(ts5.subject_name) = LOWER($5)
              ) AS teaches_subject
       FROM users u
       LEFT JOIN staff_daily_attendance sda
         ON sda.school_id = u.school_id
        AND sda.staff_user_id = u.id
        AND sda.attendance_date = $4::date
       WHERE u.school_id = $1
         AND u.role = 'TEACHER'
         AND u.is_active = TRUE
         AND ($6::uuid IS NULL OR u.id <> $6)`,
      [
        schoolId,
        slot.day_of_week,
        slot.period_no,
        date,
        slot.subject_name,
        slot.teacher_id,
      ]
    );

    const candidates = teachersRes.rows
      .filter((t) => {
        if (t.attendance_status === 'ABSENT' || t.attendance_status === 'ON_LEAVE') {
          return false;
        }
        if (t.busy_this_period || t.busy_substitution_this_period) {
          return false;
        }
        return true;
      })
      .map((t) => {
        const periodsToday = Number(t.periods_today);
        const subsToday = Number(t.substitutions_today);
        const designationMatch =
          t.designation &&
          t.designation.toLowerCase().includes(slot.subject_name.toLowerCase());

        let score = 50;
        const reasons: string[] = [];

        if (t.teaches_subject) {
          score += 35;
          reasons.push(`Teaches ${slot.subject_name}`);
        } else if (designationMatch) {
          score += 15;
          reasons.push('Subject designation match');
        }

        if (t.attendance_status === 'PRESENT') {
          score += 15;
          reasons.push('Checked in PRESENT');
        }

        const workloadPenalty = periodsToday * 4 + subsToday * 12;
        score = Math.max(score - workloadPenalty, 1);
        reasons.push(`${periodsToday} regular periods, ${subsToday} substitutions today`);

        return {
          teacherId: t.teacher_id,
          fullName: t.full_name,
          designation: t.designation,
          attendanceStatus: t.attendance_status || 'UNMARKED',
          periodsToday,
          substitutionsToday: subsToday,
          teachesSubject: t.teaches_subject,
          score,
          reasons,
        };
      })
      .sort((a, b) => b.score - a.score);

    res.json({
      slot,
      date,
      candidates,
    });
  }));

/**
 * POST /api/timetable/substitutions/assign
 */
router.post(
  '/substitutions/assign',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = assignSubstitutionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid substitution payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const assigned = await withTransaction(async (client) => {
      const slotRes = await client.query<{ day_of_week: number; period_no: number }>(
        `SELECT day_of_week, period_no FROM timetable_slots
         WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [d.timetableSlotId, schoolId]
      );
      if (slotRes.rowCount === 0) {
        throw Object.assign(new Error('Timetable slot not found'), { statusCode: 404 });
      }
      const { day_of_week, period_no } = slotRes.rows[0];

      const busyCheck = await client.query<{ id: string }>(
        `SELECT id FROM timetable_slots
         WHERE school_id = $1 AND teacher_id = $2 AND day_of_week = $3 AND period_no = $4
         LIMIT 1`,
        [schoolId, d.substituteTeacherId, day_of_week, period_no]
      );
      if (busyCheck.rowCount && busyCheck.rowCount > 0) {
        throw Object.assign(
          new Error('Substitute teacher is already scheduled for another class in this period'),
          { statusCode: 409 }
        );
      }

      const subRes = await client.query(
        `INSERT INTO daily_substitutions (
           school_id, substitution_date, timetable_slot_id,
           absent_teacher_id, substitute_teacher_id, status, notes, assigned_by
         )
         VALUES ($1, $2::date, $3, $4, $5, 'ASSIGNED', $6, $7)
         ON CONFLICT (school_id, substitution_date, timetable_slot_id)
         DO UPDATE SET
           absent_teacher_id = EXCLUDED.absent_teacher_id,
           substitute_teacher_id = EXCLUDED.substitute_teacher_id,
           status = 'ASSIGNED',
           notes = COALESCE(EXCLUDED.notes, daily_substitutions.notes),
           assigned_by = EXCLUDED.assigned_by
         RETURNING *`,
        [
          schoolId,
          d.substitutionDate,
          d.timetableSlotId,
          d.absentTeacherId,
          d.substituteTeacherId,
          d.notes ?? null,
          auth.userId,
        ]
      );

      return subRes.rows[0];
    });

    res.status(201).json({ substitution: assigned });
  }));

export default router;
