import crypto from 'crypto';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { generateCertificatePdf } from '../services/certificatePdf.service';
import { uploadBufferToS3 } from '../services/s3Media.service';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const CERTIFICATE_TYPES = [
  'BONAFIDE',
  'TRANSFER',
  'CHARACTER',
  'FEE_CLEARANCE',
  'STUDY',
] as const;

const issueCertificateSchema = z.object({
  studentId: z.string().uuid(),
  certificateType: z.enum(CERTIFICATE_TYPES),
  reason: z.string().trim().max(300).optional(),
  academicYear: z.string().trim().max(20).optional(),
});

const PREFIX_TYPE_CODE: Record<(typeof CERTIFICATE_TYPES)[number], string> = {
  BONAFIDE: 'BON',
  TRANSFER: 'TC',
  CHARACTER: 'CHR',
  FEE_CLEARANCE: 'FEE',
  STUDY: 'STD',
};

/**
 * GET /api/v1/certificates/public/verify/:token
 * Public unauthenticated QR verification endpoint for issued certificates.
 */
router.get('/public/verify/:token', asyncHandler(async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  if (!token) {
    res.status(400).json({ valid: false, error: 'Verification token is required' });
    return;
  }

  const result = await query<{
    id: string;
    certificate_no: string;
    certificate_type: string;
    verification_code: string;
    issued_at: string;
    is_revoked: boolean;
    metadata: Record<string, unknown>;
    school_name: string;
    school_slug: string;
    board: string;
    student_name: string;
    admission_no: string;
    class_name: string | null;
  }>(
    `SELECT ic.id, ic.certificate_no, ic.certificate_type, ic.verification_code,
            ic.issued_at, ic.is_revoked, ic.metadata,
            sc.name AS school_name, sc.slug AS school_slug, sc.board,
            st.full_name AS student_name, st.admission_no,
            c.display_name AS class_name
     FROM issued_certificates ic
     INNER JOIN schools sc ON sc.id = ic.school_id
     INNER JOIN students st ON st.id = ic.student_id AND st.school_id = ic.school_id
     LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
     WHERE ic.verification_code = $1
     LIMIT 1`,
    [token]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ valid: false, error: 'Certificate record not found' });
    return;
  }

  const cert = result.rows[0];
  res.json({
    valid: !cert.is_revoked,
    verified: !cert.is_revoked,
    isRevoked: cert.is_revoked,
    certificateNo: cert.certificate_no,
    certificateType: cert.certificate_type,
    verificationToken: cert.verification_code,
    issuedAt: cert.issued_at,
    school: {
      name: cert.school_name,
      slug: cert.school_slug,
      board: cert.board,
    },
    student: {
      fullName: cert.student_name,
      admissionNo: cert.admission_no,
      className: cert.class_name,
    },
    metadata: cert.metadata,
  });
}));

// All endpoints below require JWT tenant authentication
router.use(requireTenantAuth);

/**
 * GET /api/certificates (or /api/v1/certificates)
 */
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const schoolId = requireScopedSchoolId(req, res);
  if (!schoolId) return;

  const auth = req.auth!;
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : null;
  const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

  const result = await query(
    `SELECT ic.*, st.full_name AS student_name, st.admission_no
     FROM issued_certificates ic
     INNER JOIN students st ON st.id = ic.student_id AND st.school_id = ic.school_id
     WHERE ic.school_id = $1
       AND ($2::uuid IS NULL OR st.parent_user_id = $2)
       AND ($3::uuid IS NULL OR ic.student_id = $3)
     ORDER BY ic.issued_at DESC`,
    [schoolId, parentFilter, studentId]
  );

  res.json({ certificates: result.rows, count: result.rowCount });
}));

/**
 * POST /api/certificates/issue
 * Atomically increments school_certificate_counters, generates QR-embedded PDF, and persists record.
 */
router.post(
  '/issue',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = issueCertificateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid certificate payload', details: parsed.error.flatten() });
      return;
    }

    const { studentId, certificateType, reason, academicYear } = parsed.data;
    const publicBaseUrl =
      process.env.PUBLIC_API_BASE_URL || `http://localhost:${process.env.PORT || 4000}`;

    const issued = await withTransaction(async (client) => {
      const studentRes = await client.query<{
        id: string;
        full_name: string;
        admission_no: string;
        parent_name: string | null;
        dob: string | null;
        class_name: string | null;
        school_name: string;
        school_slug: string;
        school_address: string | null;
        board: string;
        affiliation_no: string | null;
        primary_color: string;
        principal_name: string | null;
        academic_year: string;
      }>(
        `SELECT st.id, st.full_name, st.admission_no, st.parent_name, st.dob::text,
                c.display_name AS class_name,
                sc.name AS school_name, sc.slug AS school_slug, sc.address AS school_address,
                sc.board, sc.affiliation_no, sc.primary_color, sc.principal_name, sc.academic_year
         FROM students st
         INNER JOIN schools sc ON sc.id = st.school_id
         LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
         WHERE st.id = $1 AND st.school_id = $2
         LIMIT 1`,
        [studentId, schoolId]
      );

      if (studentRes.rowCount === 0) {
        throw Object.assign(new Error('Student not found in this school'), { statusCode: 404 });
      }
      const st = studentRes.rows[0];
      const effectiveYear = academicYear || st.academic_year || '2026-27';
      const defaultPrefix = `${st.school_slug.slice(0, 4).toUpperCase()}/${PREFIX_TYPE_CODE[certificateType]}/${effectiveYear}/`;

      const counterRes = await client.query<{ prefix: string; last_seq: number }>(
        `INSERT INTO school_certificate_counters (
           school_id, certificate_type, prefix, academic_year, last_seq
         )
         VALUES ($1, $2, $3, $4, 1)
         ON CONFLICT (school_id, certificate_type, academic_year)
         DO UPDATE SET
           last_seq = school_certificate_counters.last_seq + 1,
           updated_at = NOW()
         RETURNING prefix, last_seq`,
        [schoolId, certificateType, defaultPrefix, effectiveYear]
      );

      const { prefix, last_seq } = counterRes.rows[0];
      const certificateNo = `${prefix}${String(last_seq).padStart(4, '0')}`;
      const verificationCode = crypto.randomBytes(12).toString('hex').toUpperCase();
      const verificationUrl = `${publicBaseUrl.replace(/\/$/, '')}/api/v1/certificates/public/verify/${verificationCode}`;
      const issuedAtIso = new Date().toISOString();

      const pdfBuffer = await generateCertificatePdf({
        schoolName: st.school_name,
        schoolAddress: st.school_address,
        board: st.board,
        affiliationNo: st.affiliation_no,
        primaryColor: st.primary_color,
        principalName: st.principal_name,
        certificateType,
        certificateNo,
        verificationCode,
        verificationUrl,
        issuedAtIso,
        studentName: st.full_name,
        admissionNo: st.admission_no,
        className: st.class_name || 'Enrolled',
        parentName: st.parent_name,
        dob: st.dob,
        academicYear: effectiveYear,
        reason: reason ?? null,
      });

      const s3Result = await uploadBufferToS3({
        schoolId,
        folder: 'certificates',
        fileName: `${certificateNo.replace(/[^\w.-]/g, '_')}.pdf`,
        contentType: 'application/pdf',
        body: pdfBuffer,
      });

      const certInsert = await client.query(
        `INSERT INTO issued_certificates (
           school_id, student_id, certificate_type, certificate_no,
           verification_code, qr_payload, pdf_s3_key, metadata, issued_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         RETURNING *`,
        [
          schoolId,
          studentId,
          certificateType,
          certificateNo,
          verificationCode,
          verificationUrl,
          s3Result.key,
          JSON.stringify({ reason: reason ?? null, academicYear: effectiveYear }),
          auth.userId,
        ]
      );

      if (certificateType === 'TRANSFER') {
        await client.query(
          `UPDATE students SET status = 'TC_ISSUED', updated_at = NOW()
           WHERE id = $1 AND school_id = $2`,
          [studentId, schoolId]
        );
      }

      return {
        certificate: certInsert.rows[0],
        verificationUrl,
        s3Uploaded: s3Result.uploaded,
        downloadUrl: s3Result.url,
      };
    });

    res.status(201).json(issued);
  }));

/**
 * GET /api/certificates/:id/pdf
 * Streams the QR-embedded certificate PDF for an issued certificate.
 */
router.get(
  '/:id/pdf',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER', 'PARENT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const certId = String(req.params.id || '');
    const parentFilter = auth.role === 'PARENT' ? auth.userId : null;

    const certRes = await query<{
      certificate_type: 'BONAFIDE' | 'TRANSFER' | 'CHARACTER' | 'FEE_CLEARANCE' | 'STUDY';
      certificate_no: string;
      verification_code: string;
      qr_payload: string;
      issued_at: string;
      metadata: { reason?: string | null; academicYear?: string };
      student_name: string;
      admission_no: string;
      parent_name: string | null;
      dob: string | null;
      class_name: string | null;
      school_name: string;
      school_address: string | null;
      board: string;
      affiliation_no: string | null;
      primary_color: string;
      principal_name: string | null;
      academic_year: string;
    }>(
      `SELECT ic.certificate_type, ic.certificate_no, ic.verification_code,
              ic.qr_payload, ic.issued_at::text, ic.metadata,
              st.full_name AS student_name, st.admission_no, st.parent_name, st.dob::text,
              c.display_name AS class_name,
              sc.name AS school_name, sc.address AS school_address, sc.board,
              sc.affiliation_no, sc.primary_color, sc.principal_name, sc.academic_year
       FROM issued_certificates ic
       INNER JOIN students st ON st.id = ic.student_id AND st.school_id = ic.school_id
       INNER JOIN schools sc ON sc.id = ic.school_id
       LEFT JOIN classes c ON c.id = st.class_id AND c.school_id = st.school_id
       WHERE ic.id = $1
         AND ic.school_id = $2
         AND ($3::uuid IS NULL OR st.parent_user_id = $3)
       LIMIT 1`,
      [certId, schoolId, parentFilter]
    );

    if (certRes.rowCount === 0) {
      res.status(404).json({ error: 'Certificate not found' });
      return;
    }

    const row = certRes.rows[0];
    const pdfBuffer = await generateCertificatePdf({
      schoolName: row.school_name,
      schoolAddress: row.school_address,
      board: row.board,
      affiliationNo: row.affiliation_no,
      primaryColor: row.primary_color,
      principalName: row.principal_name,
      certificateType: row.certificate_type,
      certificateNo: row.certificate_no,
      verificationCode: row.verification_code,
      verificationUrl: row.qr_payload,
      issuedAtIso: row.issued_at,
      studentName: row.student_name,
      admissionNo: row.admission_no,
      className: row.class_name || 'Enrolled',
      parentName: row.parent_name,
      dob: row.dob,
      academicYear: row.metadata?.academicYear || row.academic_year,
      reason: row.metadata?.reason ?? null,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${row.certificate_no.replace(/[^\w.-]/g, '_')}.pdf"`
    );
    res.send(pdfBuffer);
  }));

export default router;
