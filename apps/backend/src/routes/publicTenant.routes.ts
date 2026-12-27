import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { redis } from '../config/redis';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

interface PublicSchoolBranding {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  tagline: string | null;
  board: string;
  custom_domain: string | null;
  primary_color: string;
  secondary_color: string;
  logo_url: string | null;
  city: string | null;
  state: string | null;
  academic_year: string;
}

const resolveQuerySchema = z.object({
  slug: z.string().trim().min(1).max(100).optional(),
  domain: z.string().trim().min(1).max(255).optional(),
});

async function getCachedTenant(cacheKey: string): Promise<PublicSchoolBranding | null> {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const raw = await redis.get(cacheKey);
    return raw ? (JSON.parse(raw) as PublicSchoolBranding) : null;
  } catch {
    return null;
  }
}

async function setCachedTenant(cacheKey: string, data: PublicSchoolBranding): Promise<void> {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
    await redis.set(cacheKey, JSON.stringify(data), 'EX', 300);
  } catch {
    // Cache write failures must not break public tenant resolution
  }
}

function formatSchoolBranding(row: PublicSchoolBranding) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    shortName: row.short_name,
    tagline: row.tagline,
    board: row.board,
    customDomain: row.custom_domain,
    primaryColor: row.primary_color,
    secondaryColor: row.secondary_color,
    logoUrl: row.logo_url,
    city: row.city,
    state: row.state,
    academicYear: row.academic_year,
  };
}

/**
 * GET /api/public/tenant/resolve?slug=stxavierjaipur
 * Resolves white-label school branding before authentication by slug, custom domain, or Host header.
 */
router.get('/tenant/resolve', asyncHandler(async (req: Request, res: Response) => {
  const parsed = resolveQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const hostHeader = typeof req.headers.host === 'string' ? req.headers.host.split(':')[0] : undefined;
  const slug = parsed.data.slug?.toLowerCase();
  const domain = (parsed.data.domain || (!slug ? hostHeader : undefined))?.toLowerCase();

  if (!slug && !domain) {
    res.status(400).json({ error: 'Provide either slug or domain query parameter' });
    return;
  }

  const cacheKey = slug ? `tenant:slug:${slug}` : `tenant:domain:${domain}`;
  const cached = await getCachedTenant(cacheKey);
  if (cached) {
    res.json({ tenant: formatSchoolBranding(cached) });
    return;
  }

  const result = await query<PublicSchoolBranding>(
    `SELECT id, slug, name, short_name, tagline, board, custom_domain,
            primary_color, secondary_color, logo_url, city, state, academic_year
     FROM schools
     WHERE is_active = TRUE
       AND (
         ($1::text IS NOT NULL AND LOWER(slug) = $1)
         OR ($2::text IS NOT NULL AND LOWER(custom_domain) = $2)
       )
     LIMIT 1`,
    [slug ?? null, domain ?? null]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'School tenant not found' });
    return;
  }

  const row = result.rows[0];
  await setCachedTenant(cacheKey, row);
  res.json({ tenant: formatSchoolBranding(row) });
}));

/**
 * GET /api/public/tenant/:subdomain (and /api/v1/public/tenant/:subdomain)
 * Resolves white-label school branding by subdomain/slug path param.
 */
router.get('/tenant/:subdomain', asyncHandler(async (req: Request, res: Response) => {
  const subdomain = String(req.params.subdomain || '').trim().toLowerCase();
  if (!subdomain) {
    res.status(400).json({ error: 'Subdomain parameter is required' });
    return;
  }

  const cacheKey = `tenant:slug:${subdomain}`;
  const cached = await getCachedTenant(cacheKey);
  if (cached) {
    res.json({ tenant: formatSchoolBranding(cached) });
    return;
  }

  const result = await query<PublicSchoolBranding>(
    `SELECT id, slug, name, short_name, tagline, board, custom_domain,
            primary_color, secondary_color, logo_url, city, state, academic_year
     FROM schools
     WHERE is_active = TRUE
       AND LOWER(slug) = $1
     LIMIT 1`,
    [subdomain]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'School tenant not found' });
    return;
  }

  const row = result.rows[0];
  await setCachedTenant(cacheKey, row);
  res.json({ tenant: formatSchoolBranding(row) });
}));

/**
 * GET /api/public/schools
 * Lists active school tenants for login school-picker UI.
 */
router.get('/schools', asyncHandler(async (_req: Request, res: Response) => {
  const result = await query<PublicSchoolBranding>(
    `SELECT id, slug, name, short_name, tagline, board, custom_domain,
            primary_color, secondary_color, logo_url, city, state, academic_year
     FROM schools
     WHERE is_active = TRUE
     ORDER BY name ASC`
  );

  res.json({ schools: result.rows.map(formatSchoolBranding) });
}));

/**
 * GET /api/public/certificates/verify/:verificationCode
 * Public QR verification endpoint for issued student certificates.
 */
router.get('/certificates/verify/:verificationCode', asyncHandler(async (req: Request, res: Response) => {
  const verificationCode = String(req.params.verificationCode || '').trim();
  if (!verificationCode) {
    res.status(400).json({ error: 'Verification code is required' });
    return;
  }

  const result = await query<{
    certificate_no: string;
    certificate_type: string;
    verification_code: string;
    issued_at: string;
    is_revoked: boolean;
    school_name: string;
    school_slug: string;
    student_name: string;
    admission_no: string;
  }>(
    `SELECT ic.certificate_no,
            ic.certificate_type,
            ic.verification_code,
            ic.issued_at,
            ic.is_revoked,
            sc.name AS school_name,
            sc.slug AS school_slug,
            st.full_name AS student_name,
            st.admission_no
     FROM issued_certificates ic
     INNER JOIN schools sc ON sc.id = ic.school_id
     INNER JOIN students st ON st.id = ic.student_id AND st.school_id = ic.school_id
     WHERE ic.verification_code = $1
     LIMIT 1`,
    [verificationCode]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ valid: false, error: 'Certificate not found' });
    return;
  }

  const cert = result.rows[0];
  res.json({
    valid: !cert.is_revoked,
    isRevoked: cert.is_revoked,
    certificateNo: cert.certificate_no,
    certificateType: cert.certificate_type,
    verificationCode: cert.verification_code,
    issuedAt: cert.issued_at,
    schoolName: cert.school_name,
    schoolSlug: cert.school_slug,
    studentName: cert.student_name,
    admissionNo: cert.admission_no,
  });
}));

export default router;
