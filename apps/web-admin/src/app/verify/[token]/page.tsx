'use client';

import { useParams } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiRequest } from '@/lib/api';

interface VerifyResponse {
  valid: boolean;
  isRevoked: boolean;
  certificateNo: string;
  certificateType: string;
  verificationToken: string;
  issuedAt: string;
  school: {
    name: string;
    slug: string;
    board: string;
  };
  student: {
    fullName: string;
    admissionNo: string;
    className: string | null;
  };
  metadata?: {
    reason?: string | null;
    academicYear?: string;
  };
}

export default function PublicVerifyCertificatePage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || '';
  const [data, setData] = useState<VerifyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    apiRequest<VerifyResponse>(
      `/certificates/public/verify/${encodeURIComponent(token)}`,
      { skipAuth: true }
    )
      .then((res) => setData(res))
      .catch((err) =>
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to verify certificate token'
        )
      )
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="mx-auto max-w-2xl py-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              VidyaSetu Public QR Verification
            </p>
            <h1 className="text-lg font-bold text-slate-900">
              Certificate Authenticity Check
            </h1>
          </div>
          <span className="rounded bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700">
            {token}
          </span>
        </div>

        {loading && (
          <p className="py-8 text-center text-sm text-slate-500">
            Verifying cryptographic certificate record...
          </p>
        )}

        {!loading && errorMsg && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <div className="font-bold">Verification Failed</div>
              <div className="mt-1 text-xs">{errorMsg}</div>
            </div>
          </div>
        )}

        {!loading && data && (
          <div className="space-y-4">
            <div
              className={`flex items-center gap-3 rounded-xl border p-4 ${
                data.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              {data.valid ? (
                <ShieldCheck className="h-7 w-7 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-7 w-7 text-rose-600" />
              )}
              <div>
                <div className="text-sm font-bold">
                  {data.valid
                    ? 'Authentic & Valid School Certificate'
                    : 'Certificate Revoked'}
                </div>
                <div className="text-xs opacity-80">
                  Issued by {data.school.name} ({data.school.board})
                </div>
              </div>
            </div>

            <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-[10px] uppercase text-slate-500">Certificate Number</dt>
                <dd className="font-mono font-bold text-slate-900">{data.certificateNo}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-slate-500">Certificate Type</dt>
                <dd className="font-semibold text-slate-900">{data.certificateType}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-slate-500">Student Name</dt>
                <dd className="font-semibold text-slate-900">{data.student.fullName}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-slate-500">
                  Admission No / Class
                </dt>
                <dd className="font-mono text-slate-900">
                  {data.student.admissionNo} &bull; {data.student.className || '-'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-slate-500">Issued Date</dt>
                <dd className="font-mono text-slate-900">{data.issuedAt.slice(0, 10)}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-slate-500">Academic Year</dt>
                <dd className="font-semibold text-slate-900">
                  {data.metadata?.academicYear || '2026-27'}
                </dd>
              </div>
            </dl>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Verified directly against VidyaSetu issued_certificates ledger.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
