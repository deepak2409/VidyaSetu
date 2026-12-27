'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { AlertCircle, Award, Bell, Bus, CheckCircle2, Users } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, formatInr } from '@/lib/api';

interface ParentChildItem {
  id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  class_name: string | null;
  route_code: string | null;
  stop_name: string | null;
  fees: {
    pendingPaise: number;
    overduePaise: number;
    invoices: Array<{
      id: string;
      invoice_no: string;
      term_label: string;
      description: string;
      balance_paise: number;
      due_date: string;
      status: string;
    }>;
  };
  attendance: {
    presentDays: number;
    absentDays: number;
    totalMarked: number;
    todayStatus: string | null;
  };
  recentMarks: Array<{
    term_name: string;
    subject_name: string;
    max_marks: number;
    marks_obtained: number;
    grade: string | null;
  }>;
}

interface ParentHomeApiData {
  children: ParentChildItem[];
  circulars: Array<{
    id: string;
    title: string;
    body: string;
    published_at: string;
  }>;
}

export default function ParentPortalPage() {
  const { user, authLoading } = useTenant();
  const [data, setData] = useState<ParentHomeApiData | null>(null);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    apiRequest<ParentHomeApiData>('/parent/home')
      .then((res) => {
        setData(res);
        if (res.children.length > 0) setSelectedChildId(res.children[0].id);
      })
      .catch((err) =>
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load parent portal')
      );
  }, [user, authLoading]);

  if (!authLoading && !user) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm shadow-sm">
        <p className="text-slate-600">
          Sign in with a Parent account (e.g. <code className="font-mono">9829012345</code> /{' '}
          <code className="font-mono">Password@123</code>).
        </p>
        <Link
          href="/login"
          className="mt-4 inline-flex rounded-lg px-4 py-2 text-xs font-semibold text-white"
          style={{ backgroundColor: 'var(--brand-primary)' }}
        >
          Go to Unified Login
        </Link>
      </div>
    );
  }

  const activeChild =
    data?.children.find((c) => c.id === selectedChildId) || data?.children[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5" style={{ color: 'var(--brand-primary)' }} />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Parent Portal</h1>
            <p className="text-xs text-slate-500">
              Sibling switcher, fee ledger status, attendance, and Term-1 results.
            </p>
          </div>
        </div>

        {data && data.children.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {data.children.map((child) => {
              const active = activeChild?.id === child.id;
              return (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => setSelectedChildId(child.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-transparent text-white shadow-sm'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                  style={
                    active ? { backgroundColor: 'var(--brand-primary)' } : undefined
                  }
                >
                  {child.full_name} ({child.class_name})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {activeChild && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Student &amp; Class</div>
              <div className="mt-1 text-base font-bold text-slate-900">
                {activeChild.full_name}
              </div>
              <div className="text-xs text-slate-600">
                {activeChild.class_name} &bull; {activeChild.admission_no}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Fee Status</div>
              {activeChild.fees.overduePaise > 0 ? (
                <div className="mt-1 flex items-center gap-1.5 text-base font-bold text-rose-700">
                  <AlertCircle className="h-4 w-4" />
                  Overdue {formatInr(activeChild.fees.overduePaise)}
                </div>
              ) : (
                <div className="mt-1 flex items-center gap-1.5 text-base font-bold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  All Fees Paid
                </div>
              )}
              <div className="text-xs text-slate-500">
                Pending: {formatInr(activeChild.fees.pendingPaise)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <Bus className="h-3.5 w-3.5" /> Transport
              </div>
              <div className="mt-1 text-base font-bold text-slate-900">
                {activeChild.route_code || 'Self'}
              </div>
              <div className="text-xs text-slate-500">
                {activeChild.stop_name || 'Campus'}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-slate-900">Fee Invoices</h2>
              <div className="space-y-2 text-xs">
                {activeChild.fees.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">
                        {inv.term_label} &bull; {inv.invoice_no}
                      </div>
                      <div className="text-[11px] text-slate-500">{inv.description}</div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inv.status === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700'
                          : inv.status === 'OVERDUE'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {inv.status} ({formatInr(inv.balance_paise)})
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Award className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
                <h2 className="text-sm font-bold text-slate-900">Term-1 Marks</h2>
              </div>
              <div className="space-y-2 text-xs">
                {activeChild.recentMarks.map((m, idx) => (
                  <div
                    key={`${m.subject_name}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <span className="font-semibold text-slate-900">{m.subject_name}</span>
                    <span className="font-mono font-bold">
                      {m.marks_obtained}/{m.max_marks} ({m.grade || '-'})
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {data && data.circulars.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Bell className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
                <h2 className="text-sm font-bold text-slate-900">School Circulars</h2>
              </div>
              <div className="space-y-2 text-xs">
                {data.circulars.map((c) => (
                  <div key={c.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="font-bold text-slate-900">{c.title}</div>
                    <p className="mt-1 text-slate-600">{c.body}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
