import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { checkDatabaseHealth, pool } from './config/db';
import { checkRedisHealth, redis } from './config/redis';
import admissionsRoutes from './routes/admissions.routes';
import attendanceRoutes from './routes/attendance.routes';
import authRoutes from './routes/auth.routes';
import certificatesRoutes from './routes/certificates.routes';
import examsRoutes from './routes/exams.routes';
import feesRoutes from './routes/fees.routes';
import homeworkRoutes from './routes/homework.routes';
import marketplaceRoutes from './routes/marketplace.routes';
import parentHomeRoutes from './routes/parentHome.routes';
import payrollRoutes from './routes/payroll.routes';
import publicTenantRoutes from './routes/publicTenant.routes';
import studentPortalRoutes from './routes/studentPortal.routes';
import studentsRoutes from './routes/students.routes';
import superAdminRoutes from './routes/superAdmin.routes';
import timetableRoutes from './routes/timetable.routes';
import transportRoutes from './routes/transport.routes';
import webhooksRoutes from './routes/webhooks.routes';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
    credentials: true,
  })
);

// Capture raw body buffer for Razorpay HMAC-SHA256 webhook verification
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      (req as Request).rawBody = buf;
    },
  })
);

app.use(express.text({ type: 'text/csv', limit: '5mb' }));

app.get('/health', async (_req: Request, res: Response) => {
  const [dbHealthy, redisHealthy] = await Promise.all([
    checkDatabaseHealth(),
    checkRedisHealth(),
  ]);
  const healthy = dbHealthy;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    services: {
      postgres: dbHealthy ? 'up' : 'down',
      redis: redisHealthy ? 'up' : 'down',
    },
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/public', publicTenantRoutes);
app.use('/api/v1/public', publicTenantRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/v1/students', studentsRoutes);
app.use('/api/student-portal', studentPortalRoutes);
app.use('/api/v1/student-portal', studentPortalRoutes);
app.use('/api/fees', feesRoutes);
app.use('/api/v1/fees', feesRoutes);
app.use('/api/webhooks', webhooksRoutes);
app.use('/api/v1/webhooks', webhooksRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/v1/marketplace', marketplaceRoutes);
app.use('/api/exams', examsRoutes);
app.use('/api/v1/exams', examsRoutes);
app.use('/api/admissions', admissionsRoutes);
app.use('/api/v1/admissions', admissionsRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/v1/timetable', timetableRoutes);
app.use('/api/certificates', certificatesRoutes);
app.use('/api/v1/certificates', certificatesRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/v1/payroll', payrollRoutes);
app.use('/api/transport', transportRoutes);
app.use('/api/v1/transport', transportRoutes);
app.use('/api/homework', homeworkRoutes);
app.use('/api/v1/homework', homeworkRoutes);
app.use('/api/parent', parentHomeRoutes);
app.use('/api/v1/parent', parentHomeRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/v1/super-admin', superAdminRoutes);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Validation error', details: err.flatten() });
    return;
  }

  const typedErr = err as { statusCode?: number; code?: string; message?: string };
  if (typedErr.statusCode && typedErr.statusCode >= 400 && typedErr.statusCode < 500) {
    res.status(typedErr.statusCode).json({ error: typedErr.message || 'Request failed' });
    return;
  }

  if (typedErr.code === '23505') {
    res.status(409).json({ error: 'Duplicate record violates unique constraint' });
    return;
  }

  if (typedErr.code === '23503') {
    res.status(400).json({ error: 'Referenced entity does not exist' });
    return;
  }

  console.error('[server] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, () => {
  console.log(`[vidyasetu-backend] Listening on port ${PORT}`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[vidyasetu-backend] Received ${signal}, shutting down...`);
  server.close(async () => {
    await Promise.allSettled([pool.end(), redis.quit()]);
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

export default app;
