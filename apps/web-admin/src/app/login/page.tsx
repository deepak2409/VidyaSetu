'use client';

import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { Building2, LogIn, ShieldCheck } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';

const DEMO_ROLES = [
  {
    label: 'Super Admin',
    identifier: '9829011100',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
  {
    label: 'Principal',
    identifier: '9829011101',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
  {
    label: 'Accountant',
    identifier: '9829011102',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
  {
    label: 'Teacher',
    identifier: '9829011103',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
  {
    label: 'Student',
    identifier: 'VS2026-209',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
  {
    label: 'Parent',
    identifier: '9829012345',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
  {
    label: 'Vendor',
    identifier: '9829011109',
    passwordOrOtp: 'Password@123',
    tenantSlug: 'stxavierjaipur',
  },
];

export default function UnifiedLoginPage() {
  const router = useRouter();
  const { tenant, subdomain, isRootHost, setSubdomain, unifiedLogin } = useTenant();
  const [identifier, setIdentifier] = useState('9829011101');
  const [passwordOrOtp, setPasswordOrOtp] = useState('Password@123');
  const [selectedSlug, setSelectedSlug] = useState(subdomain);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initials = (tenant.shortName || tenant.name)
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await unifiedLogin(
        identifier.trim(),
        passwordOrOtp,
        selectedSlug || undefined
      );
      router.push(res.redirectPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col justify-center py-8">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
        <div
          className="h-2 w-full"
          style={{ backgroundColor: 'var(--brand-primary)' }}
        />

        <div className="p-6 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            {tenant.logoUrl && !isRootHost ? (
              <img
                src={tenant.logoUrl}
                alt={tenant.name}
                className="h-12 w-12 rounded-xl border border-slate-200 object-cover"
              />
            ) : (
              <div
                className="flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-white shadow-sm"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                {isRootHost ? 'VS' : initials || 'VS'}
              </div>
            )}
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {isRootHost ? 'VidyaSetu Platform Login' : tenant.name}
              </h1>
              <p className="text-xs text-slate-500">
                {isRootHost
                  ? 'Unified Sign-In across Schools, Staff, Students, Parents & Vendors'
                  : `${tenant.board} • ${tenant.city || 'Jaipur'} • ${subdomain}.localhost:3000`}
              </p>
            </div>
          </div>

          {/* 1-Click Demo Login Pills */}
          <div className="mb-5">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5" />
              1-Click Demo Credentials
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ROLES.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setIdentifier(preset.identifier);
                    setPasswordOrOtp(preset.passwordOrOtp);
                    setSelectedSlug(preset.tenantSlug);
                    if (preset.tenantSlug !== subdomain) {
                      setSubdomain(preset.tenantSlug);
                    }
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                School Subdomain
              </label>
              <select
                value={selectedSlug}
                onChange={(e) => {
                  setSelectedSlug(e.target.value);
                  setSubdomain(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
                <option value="stxavierjaipur">
                  stxavierjaipur (St. Xavier&apos;s Jaipur • #1E40AF)
                </option>
                <option value="msbsjaipur">
                  msbsjaipur (MSBS Jaipur • #047857)
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Mobile Number, Email, or Student Admission No
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. 9829011101 or VS2026-209"
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Password or Dev OTP (123456)
              </label>
              <input
                type="password"
                value={passwordOrOtp}
                onChange={(e) => setPasswordOrOtp(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <LogIn className="h-4 w-4" />
              {submitting ? 'Signing in...' : 'Sign In & Open Role Workspace'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
