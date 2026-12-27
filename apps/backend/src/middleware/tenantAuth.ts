import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

export const USER_ROLES = [
  'SUPER_ADMIN',
  'SCHOOL_ADMIN',
  'ACCOUNTANT',
  'TEACHER',
  'PARENT',
  'STUDENT',
  'VENDOR',
  'DRIVER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface AuthContext {
  userId: string;
  schoolId: string | null;
  role: UserRole;
  phone: string;
  fullName: string;
  impersonating?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      schoolId?: string | null;
      rawBody?: Buffer;
    }
  }
}

const uuidSchema = z.string().uuid();

const jwtClaimsSchema = z.object({
  sub: z.string().uuid(),
  schoolId: z.string().uuid().nullable(),
  role: z.enum(USER_ROLES),
  phone: z.string().min(1),
  fullName: z.string().min(1),
});

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET must be set in production');
    }
    return 'vidyasetu-dev-jwt-secret-change-in-production';
  }
  return secret;
}

/**
 * Strictly extracts userId, schoolId, and role from the verified Bearer JWT.
 * Only SUPER_ADMIN may override req.schoolId via X-Impersonate-School-Id or ?impersonateSchoolId=.
 */
export function requireTenantAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing bearer token' });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const parsed = jwtClaimsSchema.safeParse(decoded);

    if (!parsed.success) {
      res.status(401).json({ error: 'Malformed authentication token' });
      return;
    }

    const claims = parsed.data;
    if (claims.role !== 'SUPER_ADMIN' && !claims.schoolId) {
      res.status(403).json({ error: 'Tenant schoolId missing in token' });
      return;
    }

    let effectiveSchoolId: string | null = claims.schoolId;
    let impersonating = false;

    if (claims.role === 'SUPER_ADMIN') {
      const headerImpersonate = req.headers['x-impersonate-school-id'];
      const queryImpersonate = req.query.impersonateSchoolId;
      const rawOverride =
        typeof headerImpersonate === 'string' && headerImpersonate.trim()
          ? headerImpersonate.trim()
          : typeof queryImpersonate === 'string' && queryImpersonate.trim()
          ? queryImpersonate.trim()
          : null;

      if (rawOverride) {
        const validOverride = uuidSchema.safeParse(rawOverride);
        if (!validOverride.success) {
          res.status(400).json({ error: 'Invalid X-Impersonate-School-Id UUID' });
          return;
        }
        effectiveSchoolId = validOverride.data;
        impersonating = true;
      }
    }

    req.schoolId = effectiveSchoolId;
    req.auth = {
      userId: claims.sub,
      schoolId: effectiveSchoolId,
      role: claims.role,
      phone: claims.phone,
      fullName: claims.fullName,
      impersonating,
    };

    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({ error: 'Authentication token expired' });
      return;
    }
    res.status(401).json({ error: 'Invalid authentication token' });
  }
}

/**
 * Middleware ensuring a non-null schoolId is resolved on the request.
 */
export function requireTenant(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!requireScopedSchoolId(req, res)) return;
  next();
}

/**
 * Ensures the authenticated user has a non-null schoolId (from JWT or SUPER_ADMIN impersonation).
 */
export function requireScopedSchoolId(req: Request, res: Response): string | null {
  if (!req.auth) {
    res.status(401).json({ error: 'Unauthenticated' });
    return null;
  }
  const schoolId = req.schoolId ?? req.auth.schoolId;
  if (!schoolId) {
    res.status(403).json({ error: 'Operation requires a school-scoped session' });
    return null;
  }
  return schoolId;
}

/**
 * Role-based access control guard paired with requireTenantAuth.
 * Automatically permits SUPER_ADMIN on school-level routes whenever req.schoolId is resolved.
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Unauthenticated' });
      return;
    }
    if (req.auth.role === 'SUPER_ADMIN' && (req.schoolId || req.auth.schoolId)) {
      next();
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: 'Forbidden: insufficient role permissions',
        requiredRoles: allowedRoles,
      });
      return;
    }
    next();
  };
}
