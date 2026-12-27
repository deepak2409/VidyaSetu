import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import {
  requireRoles,
  requireScopedSchoolId,
  requireTenantAuth,
} from '../middleware/tenantAuth';
import { generatePayslipPdf } from '../services/payrollPdf.service';
import { uploadBufferToS3 } from '../services/s3Media.service';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireTenantAuth);

const upsertProfileSchema = z.object({
  staffUserId: z.string().uuid(),
  employeeCode: z.string().trim().min(1).max(40),
  bankAccountLast4: z.string().trim().length(4).optional(),
  ifscCode: z.string().trim().max(20).optional(),
  panNumber: z.string().trim().max(15).optional(),
  uanNumber: z.string().trim().max(20).optional(),
  basicPaise: z.number().int().nonnegative(),
  hraPaise: z.number().int().nonnegative().default(0),
  allowancesPaise: z.number().int().nonnegative().default(0),
  tdsDeductionPaise: z.number().int().nonnegative().default(0),
});

const createLeaveRequestSchema = z.object({
  leaveType: z.enum(['CASUAL', 'SICK', 'EARNED', 'MATERNITY', 'UNPAID']),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalDays: z.number().positive().max(180),
  reason: z.string().trim().min(2).max(500),
});

const leaveDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
});

const runPayrollSchema = z.object({
  payMonth: z.number().int().min(1).max(12),
  payYear: z.number().int().min(2020).max(2100),
  staffUserId: z.string().uuid().optional(),
  finalize: z.boolean().default(true),
});

const EPF_BASIC_CAP_PAISE = 1_500_000; // ₹15,000
const ESI_GROSS_THRESHOLD_PAISE = 2_100_000; // ₹21,000

/**
 * Computes monthly Indian statutory deductions and LOP proration.
 */
export function calculateMonthlyPayroll(params: {
  basicPaise: number;
  hraPaise: number;
  allowancesPaise: number;
  tdsProfilePaise: number;
  workingDays: number;
  lopDays: number;
}) {
  const clampedLop = Math.min(Math.max(params.lopDays, 0), params.workingDays);
  const payableDays = Math.max(params.workingDays - clampedLop, 0);
  const ratio = params.workingDays > 0 ? payableDays / params.workingDays : 1;

  const fullGrossPaise =
    params.basicPaise + params.hraPaise + params.allowancesPaise;
  const basicPaise = Math.round(params.basicPaise * ratio);
  const hraPaise = Math.round(params.hraPaise * ratio);
  const allowancesPaise = Math.round(params.allowancesPaise * ratio);
  const grossPaise = basicPaise + hraPaise + allowancesPaise;
  const lopDeductionPaise = Math.max(fullGrossPaise - grossPaise, 0);

  // EPF: 12% of Basic capped at ₹15,000
  const epfWageBase = Math.min(basicPaise, EPF_BASIC_CAP_PAISE);
  const epfPaise = Math.round(epfWageBase * 0.12);

  // ESI: 0.75% of Gross when Gross <= ₹21,000
  const esiPaise =
    grossPaise > 0 && grossPaise <= ESI_GROSS_THRESHOLD_PAISE
      ? Math.round(grossPaise * 0.0075)
      : 0;

  const tdsPaise = Math.min(params.tdsProfilePaise, Math.max(grossPaise - epfPaise - esiPaise, 0));
  const deductionsPaise = epfPaise + esiPaise + tdsPaise;
  const netPaise = Math.max(grossPaise - deductionsPaise, 0);

  return {
    workingDays: params.workingDays,
    payableDays,
    lopDays: clampedLop,
    basicPaise,
    hraPaise,
    allowancesPaise,
    grossPaise,
    epfPaise,
    esiPaise,
    tdsPaise,
    lopDeductionPaise,
    deductionsPaise,
    netPaise,
  };
}

/**
 * GET /api/payroll/profiles
 */
router.get(
  '/profiles',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const result = await query(
      `SELECT spp.*, u.full_name, u.phone, u.role, u.designation
       FROM staff_payroll_profiles spp
       INNER JOIN users u ON u.id = spp.staff_user_id AND u.school_id = spp.school_id
       WHERE spp.school_id = $1
       ORDER BY u.full_name ASC`,
      [schoolId]
    );
    res.json({ profiles: result.rows, count: result.rowCount });
  }));

/**
 * POST /api/payroll/profiles
 */
router.post(
  '/profiles',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = upsertProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payroll profile payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const staffCheck = await query<{ id: string }>(
      `SELECT id FROM users WHERE id = $1 AND school_id = $2 AND role <> 'PARENT' LIMIT 1`,
      [d.staffUserId, schoolId]
    );
    if (staffCheck.rowCount === 0) {
      res.status(404).json({ error: 'Staff user not found in this school' });
      return;
    }

    const epfEstimate = Math.round(Math.min(d.basicPaise, EPF_BASIC_CAP_PAISE) * 0.12);
    const result = await query(
      `INSERT INTO staff_payroll_profiles (
         school_id, staff_user_id, employee_code, bank_account_last4, ifsc_code,
         pan_number, uan_number, basic_paise, hra_paise, allowances_paise,
         pf_deduction_paise, tds_deduction_paise
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (school_id, staff_user_id)
       DO UPDATE SET
         employee_code = EXCLUDED.employee_code,
         bank_account_last4 = COALESCE(EXCLUDED.bank_account_last4, staff_payroll_profiles.bank_account_last4),
         ifsc_code = COALESCE(EXCLUDED.ifsc_code, staff_payroll_profiles.ifsc_code),
         pan_number = COALESCE(EXCLUDED.pan_number, staff_payroll_profiles.pan_number),
         uan_number = COALESCE(EXCLUDED.uan_number, staff_payroll_profiles.uan_number),
         basic_paise = EXCLUDED.basic_paise,
         hra_paise = EXCLUDED.hra_paise,
         allowances_paise = EXCLUDED.allowances_paise,
         pf_deduction_paise = EXCLUDED.pf_deduction_paise,
         tds_deduction_paise = EXCLUDED.tds_deduction_paise,
         updated_at = NOW()
       RETURNING *`,
      [
        schoolId,
        d.staffUserId,
        d.employeeCode,
        d.bankAccountLast4 ?? null,
        d.ifscCode ?? null,
        d.panNumber ?? null,
        d.uanNumber ?? null,
        d.basicPaise,
        d.hraPaise,
        d.allowancesPaise,
        epfEstimate,
        d.tdsDeductionPaise,
      ]
    );

    res.status(201).json({ profile: result.rows[0] });
  }));

/**
 * GET /api/payroll/leave-requests
 */
router.get(
  '/leave-requests',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'TEACHER', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const isAdmin =
      auth.role === 'SUPER_ADMIN' ||
      auth.role === 'SCHOOL_ADMIN' ||
      auth.role === 'ACCOUNTANT';
    const selfFilter = isAdmin ? null : auth.userId;

    const result = await query(
      `SELECT lr.*, u.full_name AS staff_name, u.designation
       FROM staff_leave_requests lr
       INNER JOIN users u ON u.id = lr.staff_user_id AND u.school_id = lr.school_id
       WHERE lr.school_id = $1
         AND ($2::uuid IS NULL OR lr.staff_user_id = $2)
       ORDER BY lr.created_at DESC`,
      [schoolId, selfFilter]
    );

    res.json({ leaveRequests: result.rows, count: result.rowCount });
  }));

/**
 * POST /api/payroll/leave-requests
 */
router.post(
  '/leave-requests',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'TEACHER', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const parsed = createLeaveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid leave request payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.endDate < d.startDate) {
      res.status(400).json({ error: 'endDate cannot be earlier than startDate' });
      return;
    }

    const inserted = await query(
      `INSERT INTO staff_leave_requests (
         school_id, staff_user_id, leave_type, start_date, end_date, total_days, reason, status
       )
       VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, 'PENDING')
       RETURNING *`,
      [schoolId, auth.userId, d.leaveType, d.startDate, d.endDate, d.totalDays, d.reason]
    );

    res.status(201).json({ leaveRequest: inserted.rows[0] });
  }));

/**
 * POST /api/payroll/leave-requests/:id/decision
 * Approves or rejects a leave request and updates staff_leave_balances atomically.
 */
router.post(
  '/leave-requests/:id/decision',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const requestId = String(req.params.id || '');
    const parsed = leaveDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid decision payload', details: parsed.error.flatten() });
      return;
    }

    const outcome = await withTransaction(async (client) => {
      const lrRes = await client.query<{
        id: string;
        staff_user_id: string;
        leave_type: string;
        total_days: string;
        status: string;
      }>(
        `SELECT id, staff_user_id, leave_type, total_days::text, status
         FROM staff_leave_requests
         WHERE id = $1 AND school_id = $2
         FOR UPDATE`,
        [requestId, schoolId]
      );

      if (lrRes.rowCount === 0) {
        throw Object.assign(new Error('Leave request not found'), { statusCode: 404 });
      }
      const lr = lrRes.rows[0];
      if (lr.status !== 'PENDING') {
        throw Object.assign(new Error(`Leave request already ${lr.status}`), { statusCode: 409 });
      }

      if (parsed.data.decision === 'APPROVED') {
        const days = Number(lr.total_days);
        const balRes = await client.query<{
          id: string;
          total_allocated: string;
          used_days: string;
        }>(
          `SELECT id, total_allocated::text, used_days::text
           FROM staff_leave_balances
           WHERE school_id = $1 AND staff_user_id = $2 AND leave_type = $3
           ORDER BY academic_year DESC
           LIMIT 1
           FOR UPDATE`,
          [schoolId, lr.staff_user_id, lr.leave_type]
        );

        if (balRes.rowCount && balRes.rowCount > 0) {
          const bal = balRes.rows[0];
          const remaining = Number(bal.total_allocated) - Number(bal.used_days);
          if (lr.leave_type !== 'UNPAID' && remaining < days) {
            throw Object.assign(
              new Error(`Insufficient ${lr.leave_type} leave balance (remaining: ${remaining})`),
              { statusCode: 400 }
            );
          }

          await client.query(
            `UPDATE staff_leave_balances
             SET used_days = used_days + $1, updated_at = NOW()
             WHERE id = $2 AND school_id = $3`,
            [days, bal.id, schoolId]
          );
        } else {
          await client.query(
            `INSERT INTO staff_leave_balances (
               school_id, staff_user_id, leave_type, total_allocated, used_days
             )
             VALUES ($1, $2, $3, $4, $5)`,
            [schoolId, lr.staff_user_id, lr.leave_type, lr.leave_type === 'UNPAID' ? 365 : days, days]
          );
        }
      }

      const updatedRes = await client.query(
        `UPDATE staff_leave_requests
         SET status = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3 AND school_id = $4
         RETURNING *`,
        [parsed.data.decision, auth.userId, requestId, schoolId]
      );

      return updatedRes.rows[0];
    });

    res.json({ leaveRequest: outcome });
  }));

/**
 * POST /api/payroll/run
 * Calculates EPF (12% capped ₹15k), ESI (0.75% <= ₹21k), TDS, and LOP, generating monthly payslips.
 */
router.post(
  '/run',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const parsed = runPayrollSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payroll run payload', details: parsed.error.flatten() });
      return;
    }

    const { payMonth, payYear, staffUserId, finalize } = parsed.data;
    const monthStart = `${payYear}-${String(payMonth).padStart(2, '0')}-01`;
    const daysInMonth = new Date(payYear, payMonth, 0).getDate();
    const monthEnd = `${payYear}-${String(payMonth).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

    const payslips = await withTransaction(async (client) => {
      const profilesRes = await client.query<{
        staff_user_id: string;
        basic_paise: number;
        hra_paise: number;
        allowances_paise: number;
        tds_deduction_paise: number;
      }>(
        `SELECT staff_user_id, basic_paise, hra_paise, allowances_paise, tds_deduction_paise
         FROM staff_payroll_profiles
         WHERE school_id = $1
           AND ($2::uuid IS NULL OR staff_user_id = $2)`,
        [schoolId, staffUserId ?? null]
      );

      const generated = [];
      for (const prof of profilesRes.rows) {
        const unpaidRes = await client.query<{ unpaid_days: string }>(
          `SELECT COALESCE(SUM(total_days), 0)::text AS unpaid_days
           FROM staff_leave_requests
           WHERE school_id = $1
             AND staff_user_id = $2
             AND leave_type = 'UNPAID'
             AND status = 'APPROVED'
             AND start_date <= $4::date
             AND end_date >= $3::date`,
          [schoolId, prof.staff_user_id, monthStart, monthEnd]
        );

        const absentRes = await client.query<{ absent_days: string }>(
          `SELECT COUNT(*)::text AS absent_days
           FROM staff_daily_attendance
           WHERE school_id = $1
             AND staff_user_id = $2
             AND status = 'ABSENT'
             AND attendance_date BETWEEN $3::date AND $4::date`,
          [schoolId, prof.staff_user_id, monthStart, monthEnd]
        );

        const lopDays =
          Number(unpaidRes.rows[0]?.unpaid_days || 0) +
          Number(absentRes.rows[0]?.absent_days || 0);

        const calc = calculateMonthlyPayroll({
          basicPaise: prof.basic_paise,
          hraPaise: prof.hra_paise,
          allowancesPaise: prof.allowances_paise,
          tdsProfilePaise: prof.tds_deduction_paise,
          workingDays: daysInMonth,
          lopDays,
        });

        const slipRes = await client.query(
          `INSERT INTO staff_monthly_payslips (
             school_id, staff_user_id, pay_month, pay_year,
             working_days, payable_days, basic_paise, hra_paise, allowances_paise,
             gross_paise, epf_paise, esi_paise, tds_paise, lop_deduction_paise,
             deductions_paise, net_paise, lop_days, status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
           ON CONFLICT (school_id, staff_user_id, pay_year, pay_month)
           DO UPDATE SET
             working_days = EXCLUDED.working_days,
             payable_days = EXCLUDED.payable_days,
             basic_paise = EXCLUDED.basic_paise,
             hra_paise = EXCLUDED.hra_paise,
             allowances_paise = EXCLUDED.allowances_paise,
             gross_paise = EXCLUDED.gross_paise,
             epf_paise = EXCLUDED.epf_paise,
             esi_paise = EXCLUDED.esi_paise,
             tds_paise = EXCLUDED.tds_paise,
             lop_deduction_paise = EXCLUDED.lop_deduction_paise,
             deductions_paise = EXCLUDED.deductions_paise,
             net_paise = EXCLUDED.net_paise,
             lop_days = EXCLUDED.lop_days,
             status = EXCLUDED.status
           RETURNING *`,
          [
            schoolId,
            prof.staff_user_id,
            payMonth,
            payYear,
            calc.workingDays,
            calc.payableDays,
            calc.basicPaise,
            calc.hraPaise,
            calc.allowancesPaise,
            calc.grossPaise,
            calc.epfPaise,
            calc.esiPaise,
            calc.tdsPaise,
            calc.lopDeductionPaise,
            calc.deductionsPaise,
            calc.netPaise,
            calc.lopDays,
            finalize ? 'FINALIZED' : 'DRAFT',
          ]
        );
        generated.push(slipRes.rows[0]);
      }

      return generated;
    });

    res.json({
      payMonth,
      payYear,
      generatedCount: payslips.length,
      payslips,
    });
  }));

/**
 * GET /api/payroll/payslips
 */
router.get(
  '/payslips',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'TEACHER', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const isAdmin =
      auth.role === 'SUPER_ADMIN' ||
      auth.role === 'SCHOOL_ADMIN' ||
      auth.role === 'ACCOUNTANT';
    const selfFilter = isAdmin ? null : auth.userId;

    const result = await query(
      `SELECT p.*, u.full_name AS staff_name, spp.employee_code
       FROM staff_monthly_payslips p
       INNER JOIN users u ON u.id = p.staff_user_id AND u.school_id = p.school_id
       LEFT JOIN staff_payroll_profiles spp
         ON spp.staff_user_id = p.staff_user_id AND spp.school_id = p.school_id
       WHERE p.school_id = $1
         AND ($2::uuid IS NULL OR p.staff_user_id = $2)
       ORDER BY p.pay_year DESC, p.pay_month DESC`,
      [schoolId, selfFilter]
    );

    res.json({ payslips: result.rows, count: result.rowCount });
  }));

/**
 * GET /api/payroll/payslips/:id/pdf
 * Generates and streams the Puppeteer monthly salary slip PDF.
 */
router.get(
  '/payslips/:id/pdf',
  requireRoles('SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT', 'TEACHER', 'DRIVER'),
  asyncHandler(async (req: Request, res: Response) => {
    const schoolId = requireScopedSchoolId(req, res);
    if (!schoolId) return;

    const auth = req.auth!;
    const payslipId = String(req.params.id || '');
    const isAdmin =
      auth.role === 'SUPER_ADMIN' ||
      auth.role === 'SCHOOL_ADMIN' ||
      auth.role === 'ACCOUNTANT';
    const selfFilter = isAdmin ? null : auth.userId;

    const slipRes = await query<{
      id: string;
      pay_month: number;
      pay_year: number;
      working_days: string;
      payable_days: string;
      lop_days: string;
      basic_paise: number;
      hra_paise: number;
      allowances_paise: number;
      gross_paise: number;
      epf_paise: number;
      esi_paise: number;
      tds_paise: number;
      lop_deduction_paise: number;
      deductions_paise: number;
      net_paise: number;
      status: string;
      staff_name: string;
      designation: string | null;
      employee_code: string | null;
      pan_number: string | null;
      uan_number: string | null;
      bank_account_last4: string | null;
      school_name: string;
      school_address: string | null;
      primary_color: string;
    }>(
      `SELECT p.*,
              u.full_name AS staff_name, u.designation,
              spp.employee_code, spp.pan_number, spp.uan_number, spp.bank_account_last4,
              sc.name AS school_name, sc.address AS school_address, sc.primary_color
       FROM staff_monthly_payslips p
       INNER JOIN users u ON u.id = p.staff_user_id AND u.school_id = p.school_id
       INNER JOIN schools sc ON sc.id = p.school_id
       LEFT JOIN staff_payroll_profiles spp
         ON spp.staff_user_id = p.staff_user_id AND spp.school_id = p.school_id
       WHERE p.id = $1
         AND p.school_id = $2
         AND ($3::uuid IS NULL OR p.staff_user_id = $3)
       LIMIT 1`,
      [payslipId, schoolId, selfFilter]
    );

    if (slipRes.rowCount === 0) {
      res.status(404).json({ error: 'Payslip not found' });
      return;
    }

    const row = slipRes.rows[0];
    const pdfBuffer = await generatePayslipPdf({
      schoolName: row.school_name,
      schoolAddress: row.school_address,
      primaryColor: row.primary_color,
      employeeCode: row.employee_code || 'EMP',
      staffName: row.staff_name,
      designation: row.designation,
      panNumber: row.pan_number,
      uanNumber: row.uan_number,
      bankAccountLast4: row.bank_account_last4,
      payMonth: row.pay_month,
      payYear: row.pay_year,
      workingDays: Number(row.working_days),
      payableDays: Number(row.payable_days),
      lopDays: Number(row.lop_days),
      basicPaise: row.basic_paise,
      hraPaise: row.hra_paise,
      allowancesPaise: row.allowances_paise,
      grossPaise: row.gross_paise,
      epfPaise: row.epf_paise,
      esiPaise: row.esi_paise,
      tdsPaise: row.tds_paise,
      lopDeductionPaise: row.lop_deduction_paise,
      deductionsPaise: row.deductions_paise,
      netPaise: row.net_paise,
      status: row.status,
    });

    await uploadBufferToS3({
      schoolId,
      folder: 'payslips',
      fileName: `payslip-${row.employee_code || row.id}-${row.pay_year}-${row.pay_month}.pdf`,
      contentType: 'application/pdf',
      body: pdfBuffer,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="Payslip-${row.employee_code || row.id}-${row.pay_year}-${row.pay_month}.pdf"`
    );
    res.send(pdfBuffer);
  }));

export default router;
