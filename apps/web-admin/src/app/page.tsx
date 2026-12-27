'use client';

import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  ShieldCheck,
  ShoppingBag,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { UserRole } from '@/types';

const MODULES: Array<{
  href: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}> = [
  {
    href: '/dashboard',
    title: 'Admin Dashboard & Finance',
    description:
      'Bulk CSV student importer with validation, dynamic fee structure builder, and TallyPrime Receipt XML export.',
    icon: LayoutDashboard,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'],
  },
  {
    href: '/admissions',
    title: 'Admissions CRM',
    description:
      'Walk-in Kanban & Table pipeline with 1-click transactional conversion into enrolled student + Q1 fee invoice.',
    icon: UserPlus,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
  },
  {
    href: '/timetable',
    title: 'Timetable & Smart Substitutions',
    description:
      'Conflict-free period grid paired with morning free-teacher substitution scoring and instant assignment.',
    icon: CalendarClock,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
  },
  {
    href: '/exams',
    title: 'Exams & NEP 2020 HPC',
    description:
      'Keyboard-tabbed (Enter/ArrowDown) marks entry, overdue-fee lock override, and A4 Holistic Progress Card preview.',
    icon: BookOpen,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'TEACHER'],
  },
  {
    href: '/certificates',
    title: 'QR Certificates & Public Verify',
    description:
      'Atomic sequential TC/Bonafide issuance with QR verification links at /verify/[token].',
    icon: Award,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN'],
  },
  {
    href: '/payroll',
    title: 'HR & Statutory Payroll',
    description:
      'EPF/ESI/TDS/LOP register, leave approval queue, printable A4 salary slip modal, and Bank NEFT CSV export.',
    icon: CreditCard,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ACCOUNTANT'],
  },
  {
    href: '/vendor',
    title: 'Vendor Marketplace Console',
    description:
      'Class/gender-mapped uniform & book SKU catalog plus printable roll-number sorted bag packing slips.',
    icon: ShoppingBag,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'VENDOR'],
  },
  {
    href: '/student',
    title: 'Student Portal',
    description:
      'Read-only class timetable, homework diary, attendance percentage, and Term-1 results.',
    icon: GraduationCap,
    roles: ['STUDENT'],
  },
  {
    href: '/parent',
    title: 'Parent Portal',
    description:
      'Multi-child sibling switcher, fee summary, attendance, circulars, and Term-1 academic progress.',
    icon: Users,
    roles: ['PARENT'],
  },
  {
    href: '/super-admin',
    title: 'Super Admin SaaS Console',
    description:
      'Multi-school tenant provisioning with Manage Inside School mode and monthly ₹10/student SaaS invoicing.',
    icon: ShieldCheck,
    roles: ['SUPER_ADMIN'],
  },
];

const HOME_BY_ROLE: Record<UserRole, string> = {
  SUPER_ADMIN: '/super-admin',
  SCHOOL_ADMIN: '/dashboard',
  ACCOUNTANT: '/dashboard',
  TEACHER: '/exams',
  VENDOR: '/vendor',
  STUDENT: '/student',
  PARENT: '/parent',
  DRIVER: '/dashboard',
};

export default function HomePage() {
  const { tenant, subdomain, user } = useTenant();

  const visibleModules = user
    ? MODULES.filter((m) => !m.roles || m.roles.includes(user.role))
    : MODULES;

  return (
    <div className="space-y-6">
      <section
        className="rounded-2xl border p-6 text-white shadow-sm"
        style={{
          backgroundColor: 'var(--brand-primary)',
          borderColor: 'var(--brand-border)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/80">
              Active White-Label Tenant &bull; {subdomain}
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{tenant.name}</h1>
            <p className="mt-1 text-sm text-white/90">
              {tenant.tagline || 'Unified School ERP, Payments & Academic Operations'} &bull;{' '}
              {tenant.city}, {tenant.state}
            </p>
          </div>
          {user ? (
            <Link
              href={HOME_BY_ROLE[user.role]}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow hover:bg-slate-100"
            >
              Open {user.role.replace('_', ' ')} Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow hover:bg-slate-100"
            >
              <LogIn className="h-4 w-4" />
              Unified Role Sign In
            </Link>
          )}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visibleModules.map((mod) => {
          const Icon = mod.icon;
          return (
            <Link
              key={mod.href}
              href={mod.href}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow-md"
            >
              <div>
                <div
                  className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: 'var(--brand-soft)',
                    color: 'var(--brand-primary)',
                  }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-sm font-bold text-slate-900 group-hover:underline">
                  {mod.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {mod.description}
                </p>
              </div>
              <div
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold"
                style={{ color: 'var(--brand-primary)' }}
              >
                Open module <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
