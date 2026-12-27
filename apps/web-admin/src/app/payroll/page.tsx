'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  Printer,
  X,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, downloadAuthorizedFile, formatInr } from '@/lib/api';
import { LeaveRequestRecord, PayslipRecord } from '@/types';

export default function PayrollPage() {
  const { user, tenant } = useTenant();
  const [payslips, setPayslips] = useState<PayslipRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [payMonth, setPayMonth] = useState(12);
  const [payYear, setPayYear] = useState(2026);
  const [runningPayroll, setRunningPayroll] = useState(false);
  const [modalSlip, setModalSlip] = useState<PayslipRecord | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPayrollData = useCallback(async () => {
    if (!user) return;
    try {
      const [slipsRes, leavesRes] = await Promise.all([
        apiRequest<{ payslips: PayslipRecord[] }>('/payroll/payslips'),
        apiRequest<{ leaveRequests: LeaveRequestRecord[] }>('/payroll/leave-requests'),
      ]);
      setPayslips(slipsRes.payslips);
      setLeaves(leavesRes.leaveRequests);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load payroll data');
    }
  }, [user]);

  useEffect(() => {
    void loadPayrollData();
  }, [loadPayrollData]);

  async function handleRunPayroll() {
    setRunningPayroll(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ generatedCount: number }>('/payroll/run', {
        method: 'POST',
        body: JSON.stringify({ payMonth, payYear, finalize: true }),
      });
      setStatusMsg(
        `Processed monthly payroll for ${payMonth}/${payYear}: ${res.generatedCount} payslips computed (EPF/ESI/TDS/LOP).`
      );
      await loadPayrollData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payroll run failed');
    } finally {
      setRunningPayroll(false);
    }
  }

  async function handleLeaveDecision(id: string, decision: 'APPROVED' | 'REJECTED') {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiRequest(`/payroll/leave-requests/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setStatusMsg(`Leave request ${decision.toLowerCase()}.`);
      await loadPayrollData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Leave decision failed');
    }
  }

  function handleExportNeftCsv() {
    const header =
      'Employee Code,Staff Name,Month,Year,Gross (INR),EPF (INR),ESI (INR),TDS (INR),Net Payable (INR),Payment Mode,Status';
    const rows = payslips.map((p) =>
      [
        p.employee_code || p.staff_user_id,
        `"${p.staff_name.replace(/"/g, '""')}"`,
        p.pay_month,
        p.pay_year,
        (p.gross_paise / 100).toFixed(2),
        (p.epf_paise / 100).toFixed(2),
        (p.esi_paise / 100).toFixed(2),
        (p.tds_paise / 100).toFixed(2),
        (p.net_paise / 100).toFixed(2),
        'NEFT',
        p.status,
      ].join(',')
    );
    const csv = [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NEFT-Salary-Batch-${tenant.slug}-${payYear}-${String(payMonth).padStart(2, '0')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Staff Payroll, Leave Queue &amp; Bank NEFT Export
          </h1>
          <p className="text-xs text-slate-500">
            Monthly EPF (12% capped ₹15k), ESI (0.75% &le; ₹21k), TDS, LOP calculator, and A4 payslips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={payMonth}
            onChange={(e) => setPayMonth(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                Month {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={payYear}
            onChange={(e) => setPayYear(Number(e.target.value))}
            className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-2"
          />
          <button
            type="button"
            disabled={runningPayroll || !user}
            onClick={() => void handleRunPayroll()}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <Play className="h-3.5 w-3.5" />
            {runningPayroll ? 'Computing...' : 'Run Monthly Payroll'}
          </button>
          <button
            type="button"
            onClick={handleExportNeftCsv}
            disabled={payslips.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Bank NEFT CSV
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Monthly Salary Register */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Monthly Salary Register ({payslips.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Emp Code / Staff</th>
                <th className="px-3 py-2">Period</th>
                <th className="px-3 py-2 text-right">LOP</th>
                <th className="px-3 py-2 text-right">Gross</th>
                <th className="px-3 py-2 text-right">EPF</th>
                <th className="px-3 py-2 text-right">ESI</th>
                <th className="px-3 py-2 text-right">TDS</th>
                <th className="px-3 py-2 text-right">Net Pay</th>
                <th className="px-3 py-2 text-right">Payslip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payslips.map((slip) => (
                <tr key={slip.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold">{slip.staff_name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {slip.employee_code || '-'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    {slip.pay_month}/{slip.pay_year}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{slip.lop_days}</td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatInr(slip.gross_paise)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatInr(slip.epf_paise)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatInr(slip.esi_paise)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatInr(slip.tds_paise)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                    {formatInr(slip.net_paise)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setModalSlip(slip)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        A4 Modal
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadAuthorizedFile(
                            `/payroll/payslips/${slip.id}/pdf`,
                            `Payslip-${slip.employee_code || slip.id}.pdf`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-white"
                        style={{ backgroundColor: 'var(--brand-primary)' }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {payslips.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-6 text-center text-slate-500">
                    No monthly payslips generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Leave Approval Queue */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Staff Leave Approval Queue ({leaves.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Staff</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Dates</th>
                <th className="px-3 py-2">Days</th>
                <th className="px-3 py-2">Reason</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaves.map((lr) => (
                <tr key={lr.id}>
                  <td className="px-3 py-2 font-semibold">{lr.staff_name}</td>
                  <td className="px-3 py-2">{lr.leave_type}</td>
                  <td className="px-3 py-2 font-mono">
                    {lr.start_date.slice(0, 10)} to {lr.end_date.slice(0, 10)}
                  </td>
                  <td className="px-3 py-2 font-mono">{lr.total_days}</td>
                  <td className="px-3 py-2">{lr.reason}</td>
                  <td className="px-3 py-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                      {lr.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {lr.status === 'PENDING' ? (
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleLeaveDecision(lr.id, 'APPROVED')}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          <Check className="h-3 w-3" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleLeaveDecision(lr.id, 'REJECTED')}
                          className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          <X className="h-3 w-3" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">Reviewed</span>
                    )}
                  </td>
                </tr>
              ))}
              {leaves.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    No leave requests in queue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Printable A4 Payslip Modal */}
      {modalSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{tenant.name}</h3>
                <p className="text-xs text-slate-500">
                  A4 Salary Slip &bull; {modalSlip.pay_month}/{modalSlip.pay_year}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print A4
                </button>
                <button type="button" onClick={() => setModalSlip(null)}>
                  <X className="h-5 w-5 text-slate-400" />
                </button>
              </div>
            </div>

            <div className="mb-4 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
              <div>
                <div className="text-[10px] uppercase text-slate-500">Staff Name</div>
                <div className="font-bold">{modalSlip.staff_name}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Employee Code</div>
                <div className="font-mono font-bold">{modalSlip.employee_code || '-'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">Payable / LOP Days</div>
                <div className="font-mono font-bold">
                  {modalSlip.payable_days}/{modalSlip.working_days} (LOP {modalSlip.lop_days})
                </div>
              </div>
            </div>

            <div className="grid gap-4 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 font-bold uppercase text-slate-600">Earnings</div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Basic Pay</span>
                    <span className="font-mono">{formatInr(modalSlip.basic_paise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>HRA</span>
                    <span className="font-mono">{formatInr(modalSlip.hra_paise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Allowances</span>
                    <span className="font-mono">{formatInr(modalSlip.allowances_paise)}</span>
                  </div>
                  <div className="flex justify-between border-t pt-1 font-bold">
                    <span>Gross Earnings</span>
                    <span className="font-mono">{formatInr(modalSlip.gross_paise)}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 font-bold uppercase text-slate-600">Deductions</div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>EPF (12% cap ₹15k)</span>
                    <span className="font-mono">{formatInr(modalSlip.epf_paise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>ESI (0.75% &le; ₹21k)</span>
                    <span className="font-mono">{formatInr(modalSlip.esi_paise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TDS</span>
                    <span className="font-mono">{formatInr(modalSlip.tds_paise)}</span>
                  </div>
                  <div className="flex justify-between border-t pt-1 font-bold">
                    <span>Total Deductions</span>
                    <span className="font-mono">{formatInr(modalSlip.deductions_paise)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-900">
              <span>Net Salary Payable</span>
              <span className="font-mono">{formatInr(modalSlip.net_paise)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
