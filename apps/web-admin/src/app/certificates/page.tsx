'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  QrCode,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, downloadAuthorizedFile } from '@/lib/api';
import { IssuedCertificate, StudentRecord } from '@/types';

export default function CertificatesPage() {
  const { user, tenant } = useTenant();
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [certificates, setCertificates] = useState<IssuedCertificate[]>([]);
  const [studentId, setStudentId] = useState('');
  const [certificateType, setCertificateType] = useState<
    'BONAFIDE' | 'TRANSFER' | 'CHARACTER' | 'FEE_CLEARANCE' | 'STUDY'
  >('BONAFIDE');
  const [reason, setReason] = useState('Passport / Scholarship Application');
  const [issuing, setIssuing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const [stRes, certRes] = await Promise.all([
        apiRequest<{ students: StudentRecord[] }>('/students?limit=200'),
        apiRequest<{ certificates: IssuedCertificate[] }>('/certificates'),
      ]);
      setStudents(stRes.students);
      setCertificates(certRes.certificates);
      if (stRes.students.length > 0 && !studentId) {
        setStudentId(stRes.students[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load certificates');
    }
  }, [user, studentId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleIssueCertificate(e: React.FormEvent) {
    e.preventDefault();
    if (!studentId) return;
    setIssuing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ certificate: IssuedCertificate }>(
        '/certificates/issue',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId,
            certificateType,
            reason,
            academicYear: tenant.academicYear,
          }),
        }
      );
      setStatusMsg(
        `Issued ${res.certificate.certificate_type} #${res.certificate.certificate_no} (QR token: ${res.certificate.verification_code}).`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Certificate issuance failed');
    } finally {
      setIssuing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          Sequential Certificates &amp; QR Verification
        </h1>
        <p className="text-xs text-slate-500">
          Atomic counter-backed Transfer &amp; Bonafide issuance with tamper-proof QR verification.
        </p>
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

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <Award className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
          <h2 className="text-sm font-bold text-slate-900">
            Issue New Sequential Certificate
          </h2>
        </div>

        <form onSubmit={handleIssueCertificate} className="grid gap-3 text-xs md:grid-cols-4">
          <div>
            <label className="mb-1 block font-medium text-slate-600">Student</label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.admission_no})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-600">
              Certificate Type
            </label>
            <select
              value={certificateType}
              onChange={(e) =>
                setCertificateType(e.target.value as typeof certificateType)
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            >
              <option value="BONAFIDE">BONAFIDE</option>
              <option value="TRANSFER">TRANSFER (TC)</option>
              <option value="CHARACTER">CHARACTER</option>
              <option value="STUDY">STUDY</option>
              <option value="FEE_CLEARANCE">FEE CLEARANCE</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-600">Purpose / Reason</label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={issuing || !studentId || !user}
              className="w-full rounded-lg px-4 py-2 font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              {issuing ? 'Generating QR PDF...' : 'Issue Certificate'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Issued Certificates Registry ({certificates.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Certificate No</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">QR Token</th>
                <th className="px-3 py-2">Issued At</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {certificates.map((cert) => (
                <tr key={cert.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono font-semibold">
                    {cert.certificate_no}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                      {cert.certificate_type}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium">{cert.student_name}</div>
                    <div className="text-[11px] text-slate-500">{cert.admission_no}</div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">
                    {cert.verification_code}
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    {cert.issued_at.slice(0, 10)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        href={`/verify/${cert.verification_code}`}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        Verify Page
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadAuthorizedFile(
                            `/certificates/${cert.id}/pdf`,
                            `${cert.certificate_no.replace(/[^\w.-]/g, '_')}.pdf`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold text-white"
                        style={{ backgroundColor: 'var(--brand-primary)' }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {certificates.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                    No certificates issued yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
