import { Request, Response, Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { query } from '../config/db';
import {
  getJwtSecret,
  requireTenantAuth,
  UserRole,
} from '../middleware/tenantAuth';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const loginSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  password: z.string().min(1).max(200),
  schoolSlug: z.string().trim().min(1).max(100).optional(),
});

const parentVerifyOtpSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  otp: z.string().trim().min(4).max(12).optional(),
  password: z.string().min(1).max(200).optional(),
  schoolSlug: z.string().trim().min(1).max(100).optional(),
});

const unifiedLoginSchema = z.object({
  subdomain: z.string().trim().min(1).max(100).optional(),
  schoolSlug: z.string().trim().min(1).max(100).optional(),
  identifier: z.string().trim().min(2).max(150),
  passwordOrOtp: z.string().min(1).max(200),
});

const REDIRECT_BY_ROLE: Record<UserRole, string> = {
  SUPER_ADMIN: '/super-admin',
  SCHOOL_ADMIN: '/dashboard',
  ACCOUNTANT: '/dashboard',
  TEACHER: '/exams',
  VENDOR: '/vendor',
  STUDENT: '/student',
  PARENT: '/parent',
  DRIVER: '/dashboard',
};

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
});

interface UserLoginRow {
  id: string;
  school_id: string | null;
  role: UserRole;
  full_name: string;
  phone: string;
  email: string | null;
  password_hash: string;
  designation: string | null;
  is_active: boolean;
  school_slug: string | null;
  school_name: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  logo_url: string | null;
  school_active: boolean | null;
}

function buildAuthResponse(user: UserLoginRow) {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
  const token = jwt.sign(
    {
      sub: user.id,
      schoolId: user.school_id,
      role: user.role,
      phone: user.phone,
      fullName: user.full_name,
    },
    getJwtSecret(),
    { expiresIn }
  );

  return {
    token,
    role: user.role,
    redirectPath: REDIRECT_BY_ROLE[user.role],
    user: {
      id: user.id,
      schoolId: user.school_id,
      role: user.role,
      fullName: user.full_name,
      phone: user.phone,
      email: user.email,
      designation: user.designation,
    },
    school: user.school_id
      ? {
          id: user.school_id,
          slug: user.school_slug,
          name: user.school_name,
          primaryColor: user.primary_color,
          secondaryColor: user.secondary_color,
          logoUrl: user.logo_url,
        }
      : null,
  };
}

async function findUsersByPhone(normalizedPhone: string, schoolSlug?: string) {
  if (schoolSlug) {
    return query<UserLoginRow>(
      `SELECT u.id, u.school_id, u.role, u.full_name, u.phone, u.email,
              u.password_hash, u.designation, u.is_active,
              s.slug AS school_slug, s.name AS school_name,
              s.primary_color, s.secondary_color, s.logo_url,
              s.is_active AS school_active
       FROM users u
       LEFT JOIN schools s ON s.id = u.school_id
       WHERE u.phone = $1
         AND (LOWER(s.slug) = LOWER($2) OR (u.role = 'SUPER_ADMIN' AND u.school_id IS NULL))
       LIMIT 2`,
      [normalizedPhone, schoolSlug]
    );
  }
  return query<UserLoginRow>(
    `SELECT u.id, u.school_id, u.role, u.full_name, u.phone, u.email,
            u.password_hash, u.designation, u.is_active,
            s.slug AS school_slug, s.name AS school_name,
            s.primary_color, s.secondary_color, s.logo_url,
            s.is_active AS school_active
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.phone = $1`,
    [normalizedPhone]
  );
}

/**
 * POST /api/auth/login
 * Authenticates a user by phone + password (optionally scoped by schoolSlug) and returns a signed JWT.
 */
router.post('/login', asyncHandler(async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
    return;
  }

  const { phone, password, schoolSlug } = parsed.data;
  const result = await findUsersByPhone(phone.replace(/\s+/g, ''), schoolSlug);

  if (result.rowCount === 0) {
    res.status(401).json({ error: 'Invalid phone number or password' });
    return;
  }

  if (result.rows.length > 1) {
    res.status(409).json({
      error: 'Phone number belongs to multiple schools; specify schoolSlug',
      schools: result.rows.map((r) => ({
        slug: r.school_slug,
        name: r.school_name,
      })),
    });
    return;
  }

  const user = result.rows[0];
  if (!user.is_active) {
    res.status(403).json({ error: 'User account is disabled' });
    return;
  }

  if (user.school_id && user.school_active === false) {
    res.status(403).json({ error: 'School tenant is suspended' });
    return;
  }

  const passwordOk = await bcrypt.compare(password, user.password_hash);
  if (!passwordOk) {
    res.status(401).json({ error: 'Invalid phone number or password' });
    return;
  }

  await query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [
    user.id,
  ]);

  res.json(buildAuthResponse(user));
}));

/**
 * POST /api/auth/staff-login
 * Authenticates staff accounts (all non-PARENT roles) and returns a signed JWT.
 */
router.post('/staff-login', asyncHandler(async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid staff login payload', details: parsed.error.flatten() });
    return;
  }

  const { phone, password, schoolSlug } = parsed.data;
  const result = await findUsersByPhone(phone.replace(/\s+/g, ''), schoolSlug);
  const staffRows = result.rows.filter((r) => r.role !== 'PARENT');

  if (staffRows.length === 0) {
    res.status(401).json({ error: 'Invalid staff phone number or password' });
    return;
  }
  if (staffRows.length > 1) {
    res.status(409).json({ error: 'Staff phone belongs to multiple schools; specify schoolSlug' });
    return;
  }

  const user = staffRows[0];
  if (!user.is_active || (user.school_id && user.school_active === false)) {
    res.status(403).json({ error: 'Account or school tenant is disabled' });
    return;
  }

  const passwordOk = await bcrypt.compare(password, user.password_hash);
  if (!passwordOk) {
    res.status(401).json({ error: 'Invalid staff phone number or password' });
    return;
  }

  await query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [
    user.id,
  ]);

  res.json(buildAuthResponse(user));
}));

/**
 * POST /api/auth/parent-verify-otp
 * Verifies parent OTP (dev OTP 123456 in non-production, or bcrypt password) and returns a signed JWT.
 */
router.post('/parent-verify-otp', asyncHandler(async (req: Request, res: Response) => {
  const parsed = parentVerifyOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid parent verification payload', details: parsed.error.flatten() });
    return;
  }

  const { phone, otp, password, schoolSlug } = parsed.data;
  const result = await findUsersByPhone(phone.replace(/\s+/g, ''), schoolSlug);
  const parentRows = result.rows.filter((r) => r.role === 'PARENT');

  if (parentRows.length === 0) {
    res.status(401).json({ error: 'Parent account not found' });
    return;
  }
  if (parentRows.length > 1) {
    res.status(409).json({ error: 'Parent phone belongs to multiple schools; specify schoolSlug' });
    return;
  }

  const user = parentRows[0];
  if (!user.is_active || (user.school_id && user.school_active === false)) {
    res.status(403).json({ error: 'Parent account or school tenant is disabled' });
    return;
  }

  const expectedDevOtp = process.env.DEV_PARENT_OTP || '123456';
  const otpValid =
    Boolean(otp) &&
    process.env.NODE_ENV !== 'production' &&
    otp === expectedDevOtp;
  const passwordValid = password ? await bcrypt.compare(password, user.password_hash) : false;

  if (!otpValid && !passwordValid) {
    res.status(401).json({ error: 'Invalid OTP or password' });
    return;
  }

  await query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [
    user.id,
  ]);

  res.json(buildAuthResponse(user));
}));

/**
 * POST /api/auth/unified-login
 * Unified white-label login supporting phone, email, or student admission_no and returning role + redirectPath.
 */
router.post('/unified-login', asyncHandler(async (req: Request, res: Response) => {
  const parsed = unifiedLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid unified login payload', details: parsed.error.flatten() });
    return;
  }

  const slug = (parsed.data.subdomain || parsed.data.schoolSlug || '').trim().toLowerCase() || null;
  const rawIdentifier = parsed.data.identifier.trim();
  const normalizedPhone = rawIdentifier.replace(/\s+/g, '');
  const credential = parsed.data.passwordOrOtp;

  const result = await query<UserLoginRow>(
    `SELECT DISTINCT u.id, u.school_id, u.role, u.full_name, u.phone, u.email,
            u.password_hash, u.designation, u.is_active,
            s.slug AS school_slug, s.name AS school_name,
            s.primary_color, s.secondary_color, s.logo_url,
            s.is_active AS school_active
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     LEFT JOIN students st ON st.student_user_id = u.id AND st.school_id = u.school_id
     WHERE (
         u.phone = $1
         OR (u.email IS NOT NULL AND LOWER(u.email) = LOWER($2))
         OR (st.admission_no IS NOT NULL AND LOWER(st.admission_no) = LOWER($2))
       )
       AND (
         $3::text IS NULL
         OR LOWER(s.slug) = $3
         OR u.role = 'SUPER_ADMIN'
       )
     LIMIT 3`,
    [normalizedPhone, rawIdentifier, slug]
  );

  if (result.rowCount === 0) {
    res.status(401).json({ error: 'Invalid credentials or school tenant' });
    return;
  }

  let candidates = result.rows;
  if (slug && candidates.length > 1) {
    const exactTenant = candidates.filter((r) => r.school_slug?.toLowerCase() === slug);
    if (exactTenant.length > 0) candidates = exactTenant;
  }

  if (candidates.length > 1) {
    res.status(409).json({
      error: 'Identifier matches multiple school accounts; select a school tenant',
      schools: candidates.map((r) => ({ slug: r.school_slug, name: r.school_name })),
    });
    return;
  }

  const user = candidates[0];
  if (!user.is_active) {
    res.status(403).json({ error: 'User account is disabled' });
    return;
  }
  if (user.school_id && user.school_active === false) {
    res.status(403).json({ error: 'School tenant is suspended' });
    return;
  }

  const expectedDevOtp = process.env.DEV_PARENT_OTP || '123456';
  const otpValid =
    (user.role === 'PARENT' || user.role === 'STUDENT') &&
    process.env.NODE_ENV !== 'production' &&
    credential === expectedDevOtp;
  const passwordValid = await bcrypt.compare(credential, user.password_hash);

  if (!otpValid && !passwordValid) {
    res.status(401).json({ error: 'Invalid password or OTP' });
    return;
  }

  await query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [
    user.id,
  ]);

  res.json(buildAuthResponse(user));
}));

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile and tenant school details strictly from JWT claims.
 */
router.get('/me', requireTenantAuth, asyncHandler(async (req: Request, res: Response) => {
  const auth = req.auth!;
  const result = await query<{
    id: string;
    school_id: string | null;
    role: UserRole;
    full_name: string;
    phone: string;
    email: string | null;
    designation: string | null;
    avatar_url: string | null;
    school_slug: string | null;
    school_name: string | null;
    primary_color: string | null;
    secondary_color: string | null;
    logo_url: string | null;
    academic_year: string | null;
  }>(
    `SELECT u.id, u.school_id, u.role, u.full_name, u.phone, u.email,
            u.designation, u.avatar_url,
            s.slug AS school_slug, s.name AS school_name,
            s.primary_color, s.secondary_color, s.logo_url, s.academic_year
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.id = $1
       AND ($2::uuid IS NULL OR u.role = 'SUPER_ADMIN' OR u.school_id = $2)
     LIMIT 1`,
    [auth.userId, auth.schoolId]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Authenticated user not found' });
    return;
  }

  const row = result.rows[0];
  res.json({
    user: {
      id: row.id,
      schoolId: row.school_id,
      role: row.role,
      fullName: row.full_name,
      phone: row.phone,
      email: row.email,
      designation: row.designation,
      avatarUrl: row.avatar_url,
    },
    school: row.school_id
      ? {
          id: row.school_id,
          slug: row.school_slug,
          name: row.school_name,
          primaryColor: row.primary_color,
          secondaryColor: row.secondary_color,
          logoUrl: row.logo_url,
          academicYear: row.academic_year,
        }
      : null,
  });
}));

/**
 * POST /api/auth/change-password
 */
router.post('/change-password', requireTenantAuth, asyncHandler(async (req: Request, res: Response) => {
  const auth = req.auth!;
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid password payload', details: parsed.error.flatten() });
    return;
  }

  const userRes = await query<{ password_hash: string }>(
    `SELECT password_hash FROM users WHERE id = $1 AND ($2::uuid IS NULL OR school_id = $2) LIMIT 1`,
    [auth.userId, auth.schoolId]
  );

  if (userRes.rowCount === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const matches = await bcrypt.compare(parsed.data.currentPassword, userRes.rows[0].password_hash);
  if (!matches) {
    res.status(401).json({ error: 'Current password is incorrect' });
    return;
  }

  const nextHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await query(
    `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2 AND ($3::uuid IS NULL OR school_id = $3)`,
    [nextHash, auth.userId, auth.schoolId]
  );

  res.json({ message: 'Password updated successfully' });
}));

export default router;
