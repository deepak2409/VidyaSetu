import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { redis } from '../config/redis';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);

const startTripSchema = z.object({
  tripDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  direction: z.enum(['MORNING_PICKUP', 'AFTERNOON_DROP']),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

const updateLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const boardingLogSchema = z.object({
  studentId: z.string().uuid(),
  stopId: z.string().uuid().optional(),
  eventType: z.enum(['BOARDED', 'ALIGHTED', 'ABSENT']),
});

/**
 * GET /api/transport/routes
 */
router.get('/routes', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const routesRes = await query(
    `SELECT tr.*, u.full_name AS driver_name, u.phone AS driver_phone
     FROM transport_routes tr
     LEFT JOIN users u ON u.id = tr.driver_user_id AND u.school_id = tr.school_id
     WHERE tr.school_id = $1
     ORDER BY tr.route_code ASC`,
    [schoolId]
  );

  const stopsRes = await query(
    `SELECT * FROM transport_stops
     WHERE school_id = $1
     ORDER BY route_id ASC, stop_order ASC`,
    [schoolId]
  );

  const stopsByRoute = new Map<string, typeof stopsRes.rows>();
  for (const stop of stopsRes.rows) {
    const list = stopsByRoute.get(stop.route_id) || [];
    list.push(stop);
    stopsByRoute.set(stop.route_id, list);
  }

  const routes = routesRes.rows.map((r) => ({
    ...r,
    stops: stopsByRoute.get(r.id) || [],
  }));

  res.json({ routes, count: routes.length });
}));

/**
 * POST /api/transport/routes/:routeId/trips/start
 */
router.post(
  '/routes/:routeId/trips/start',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const routeId = String(req.params.routeId || '');
    const parsed = startTripSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid trip start payload', details: parsed.error.flatten() });
      return;
    }

    const tripDate = parsed.data.tripDate || new Date().toISOString().slice(0, 10);

    const routeRes = await query<{ id: string; driver_user_id: string | null }>(
      `SELECT id, driver_user_id FROM transport_routes
       WHERE id = $1 AND school_id = $2 AND is_active = TRUE LIMIT 1`,
      [routeId, schoolId]
    );
    if (routeRes.rowCount === 0) {
      res.status(404).json({ error: 'Active transport route not found' });
      return;
    }

    const tripRes = await query(
      `INSERT INTO transport_trips (
         school_id, route_id, driver_user_id, trip_date, direction,
         status, started_at, last_latitude, last_longitude
       )
       VALUES ($1, $2, $3, $4::date, $5, 'IN_PROGRESS', NOW(), $6, $7)
       ON CONFLICT (school_id, route_id, trip_date, direction)
       DO UPDATE SET
         status = 'IN_PROGRESS',
         driver_user_id = COALESCE(EXCLUDED.driver_user_id, transport_trips.driver_user_id),
         started_at = COALESCE(transport_trips.started_at, NOW()),
         last_latitude = COALESCE(EXCLUDED.last_latitude, transport_trips.last_latitude),
         last_longitude = COALESCE(EXCLUDED.last_longitude, transport_trips.last_longitude)
       RETURNING *`,
      [
        schoolId,
        routeId,
        routeRes.rows[0].driver_user_id || auth.userId,
        tripDate,
        parsed.data.direction,
        parsed.data.latitude ?? null,
        parsed.data.longitude ?? null,
      ]
    );

    res.status(201).json({ trip: tripRes.rows[0] });
  }));

/**
 * POST /api/transport/trips/:tripId/location
 */
router.post(
  '/trips/:tripId/location',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const tripId = String(req.params.tripId || '');
    const parsed = updateLocationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid GPS coordinates', details: parsed.error.flatten() });
      return;
    }

    const updated = await query(
      `UPDATE transport_trips
       SET last_latitude = $1, last_longitude = $2
       WHERE id = $3 AND school_id = $4
       RETURNING *`,
      [parsed.data.latitude, parsed.data.longitude, tripId, schoolId]
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }

    try {
      if (redis.status === 'wait') await redis.connect();
      await redis.set(
        `transport:trip:${schoolId}:${tripId}:location`,
        JSON.stringify({
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
          updatedAt: new Date().toISOString(),
        }),
        'EX',
        3600
      );
    } catch {
      // Non-fatal Redis cache update
    }

    res.json({ trip: updated.rows[0] });
  }));

/**
 * POST /api/transport/trips/:tripId/boarding
 */
router.post(
  '/trips/:tripId/boarding',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const tripId = String(req.params.tripId || '');
    const parsed = boardingLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid boarding log payload', details: parsed.error.flatten() });
      return;
    }

    const log = await withTransaction(async (client) => {
      const tripCheck = await client.query<{ id: string }>(
        `SELECT id FROM transport_trips WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [tripId, schoolId]
      );
      if (tripCheck.rowCount === 0) {
        throw Object.assign(new Error('Trip not found in this school'), { statusCode: 404 });
      }

      const stCheck = await client.query<{ id: string }>(
        `SELECT id FROM students WHERE id = $1 AND school_id = $2 LIMIT 1`,
        [parsed.data.studentId, schoolId]
      );
      if (stCheck.rowCount === 0) {
        throw Object.assign(new Error('Student not found in this school'), { statusCode: 404 });
      }

      const ins = await client.query(
        `INSERT INTO transport_boarding_logs (
           school_id, trip_id, student_id, stop_id, event_type, recorded_by
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (school_id, trip_id, student_id, event_type)
         DO UPDATE SET
           stop_id = COALESCE(EXCLUDED.stop_id, transport_boarding_logs.stop_id),
           recorded_at = NOW(),
           recorded_by = EXCLUDED.recorded_by
         RETURNING *`,
        [
          schoolId,
          tripId,
          parsed.data.studentId,
          parsed.data.stopId ?? null,
          parsed.data.eventType,
          auth.userId,
        ]
      );
      return ins.rows[0];
    });

    res.status(201).json({ boardingLog: log });
  }));

/**
 * POST /api/transport/trips/:tripId/complete
 */
router.post(
  '/trips/:tripId/complete',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const tripId = String(req.params.tripId || '');
    const updated = await query(
      `UPDATE transport_trips
       SET status = 'COMPLETED', ended_at = NOW()
       WHERE id = $1 AND school_id = $2
       RETURNING *`,
      [tripId, schoolId]
    );

    if (updated.rowCount === 0) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }

    res.json({ trip: updated.rows[0] });
  }));

/**
 * GET /api/transport/trips/:tripId
 */
router.get('/trips/:tripId', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const tripId = String(req.params.tripId || '');
  const tripRes = await query(
    `SELECT tt.*, tr.route_code, tr.route_name, tr.vehicle_number
     FROM transport_trips tt
     INNER JOIN transport_routes tr ON tr.id = tt.route_id AND tr.school_id = tt.school_id
     WHERE tt.id = $1 AND tt.school_id = $2
     LIMIT 1`,
    [tripId, schoolId]
  );

  if (tripRes.rowCount === 0) {
    res.status(404).json({ error: 'Trip not found' });
    return;
  }

  const logsRes = await query(
    `SELECT tbl.*, st.full_name AS student_name, st.admission_no, ts.stop_name
     FROM transport_boarding_logs tbl
     INNER JOIN students st ON st.id = tbl.student_id AND st.school_id = tbl.school_id
     LEFT JOIN transport_stops ts ON ts.id = tbl.stop_id AND ts.school_id = tbl.school_id
     WHERE tbl.trip_id = $1 AND tbl.school_id = $2
     ORDER BY tbl.recorded_at DESC`,
    [tripId, schoolId]
  );

  res.json({
    trip: tripRes.rows[0],
    boardingLogs: logsRes.rows,
  });
}));

export default router;
