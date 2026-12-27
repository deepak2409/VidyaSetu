'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarClock,
  CreditCard,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogIn,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { UserRole } from '@/types';

interface NavEntry {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const ROLE_NAV_ITEMS: NavEntry[] = [
  {
    href: '/super-admin',
    label: 'All Schools (SaaS)',
    icon: ShieldCheck,
    roles: ['SUPER_ADMIN'],
  },
  {
    href: '/dashboard',
    label: 'Dashboard & Fees',
    icon: LayoutDashboard,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'],
  },
  {
    href: '/admissions',
    label: 'Admissions CRM',
    icon: UserPlus,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
  },
  {
    href: '/timetable',
    label: 'Timetable & Subs',
    icon: CalendarClock,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
  },
  {
    href: '/exams',
    label: 'Exams & Marks',
    icon: BookOpen,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
  },
  {
    href: '/certificates',
    label: 'Certificates & QR',
    icon: Award,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
  },
  {
    href: '/payroll',
    label: 'Staff Payroll & HR',
    icon: CreditCard,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'],
  },
  {
    href: '/vendor',
    label: 'Vendor Catalog',
    icon: ShoppingBag,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'VENDOR'],
  },
  {
    href: '/student',
    label: 'Student Portal',
    icon: GraduationCap,
    roles: ['STUDENT'],
  },
  {
    href: '/parent',
    label: 'Parent Portal',
    icon: Users,
    roles: ['PARENT'],
  },
];

export function RoleSidebarLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, tenant, impersonatedSchoolId, exitImpersonation } = useTenant();

  const isMinimalPublicRoute =
    pathname === '/login' || pathname?.startsWith('/verify/');

  const isInsideSchoolRoute =
    pathname !== '/super-admin' && pathname !== '/login' && pathname !== '/';

  const showSuperAdminBanner =
    user?.role === 'SUPER_ADMIN' &&
    (Boolean(impersonatedSchoolId) || isInsideSchoolRoute);

  if (isMinimalPublicRoute) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    );
  }

  const visibleItems = user
    ? ROLE_NAV_ITEMS.filter((item) => {
        if (user.role === 'SUPER_ADMIN' && !impersonatedSchoolId && pathname === '/super-admin') {
          return item.href === '/super-admin';
        }
        return item.roles.includes(user.role);
      })
    : [];

  return (
    <div>
      {showSuperAdminBanner && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 sm:px-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 text-amber-700" />
              <span>
                Viewing as Platform Super-Admin inside{' '}
                <strong className="underline">{tenant.name}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                exitImpersonation();
                router.push('/super-admin');
              }}
              className="inline-flex items-center gap-1 rounded-md bg-amber-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to All Schools (/super-admin)
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        <aside className="w-full shrink-0 lg:w-56">
          <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {user ? `${user.role.replace('_', ' ')} Menu` : 'Portal Navigation'}
              </span>
            </div>

            <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
              <Link
                href="/"
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  pathname === '/'
                    ? 'text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
                style={
                  pathname === '/'
                    ? { backgroundColor: 'var(--brand-primary)' }
                    : undefined
                }
              >
                <Home className="h-4 w-4" />
                Portal Home
              </Link>

              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href || pathname?.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                      active
                        ? 'text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                    style={
                      active
                        ? { backgroundColor: 'var(--brand-primary)' }
                        : undefined
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}

              {!user && (
                <Link
                  href="/login"
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-white shadow-sm"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                >
                  <LogIn className="h-4 w-4" />
                  Unified Sign In
                </Link>
              )}
            </nav>
          </div>
        </aside>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
