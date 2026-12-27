'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React from 'react';
import { Building2, LogIn, LogOut } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';

export function TenantHeader() {
  const router = useRouter();
  const { tenant, subdomain, isRootHost, setSubdomain, user, logout } = useTenant();

  const initials = (tenant.shortName || tenant.name)
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div
        className="h-1.5 w-full"
        style={{ backgroundColor: 'var(--brand-primary)' }}
      />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold text-white shadow-sm"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            {isRootHost && !user ? 'VS' : initials || 'VS'}
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900">
                {isRootHost && !user
                  ? 'VidyaSetu School OS'
                  : tenant.shortName || tenant.name}
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--brand-soft)',
                  color: 'var(--brand-primary)',
                  border: '1px solid var(--brand-border)',
                }}
              >
                {tenant.board} &bull; {tenant.academicYear}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {tenant.name} &bull;{' '}
              <span className="font-mono text-[11px]">{subdomain}.vidyasetu.in</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
            <Building2 className="h-3.5 w-3.5 text-slate-500" />
            <select
              aria-label="Switch school tenant"
              value={subdomain}
              onChange={(e) => setSubdomain(e.target.value)}
              className="bg-transparent font-medium text-slate-700 focus:outline-none"
            >
              <option value="stxavierjaipur">stxavierjaipur (#1E40AF)</option>
              <option value="msbsjaipur">msbsjaipur (#047857)</option>
            </select>
          </div>

          {user ? (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
              <div>
                <span className="font-semibold text-slate-900">{user.fullName}</span>
                <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  logout();
                  router.push('/login');
                }}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
