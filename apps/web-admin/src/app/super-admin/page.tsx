'use client';

import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  IndianRupee,
  Plus,
  Receipt,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { apiRequest, formatInr } from '@/lib/api';
import { SaasInvoiceRecord, SaasTenantRecord } from '@/types';

export default function SuperAdminPage() {
  const router = useRouter();
  const { user, enterSchoolAsSuperAdmin } = useTenant();
  const [tenants, setTenants] = useState<SaasTenantRecord[]>([]);
  const [invoices, setInvoices] = useState<SaasInvoiceRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Onboarding form with live white-label preview
  const [slug, setSlug] = useState('dpsjaipur');
  const [name, setName] = useState('Delhi Public School, Jaipur');
  const [shortName, setShortName] = useState('DPS Jaipur');
  const [board, setBoard] = useState('CBSE');
  const [primaryColor, setPrimaryColor] = useState('#7C3AED');
  const [city, setCity] = useState('Jaipur');
  const [stateName, setStateName] = useState('Rajasthan');
  const [adminFullName, setAdminFullName] = useState('Anurag Singhania');
  const [adminPhone, setAdminPhone] = useState('9829088101');
  const [adminPassword, setAdminPassword] = useState('Password@123');
  const [provisioning, setProvisioning] = useState(false);

  // Monthly ₹10/student SaaS billing
  const [billingStart, setBillingStart] = useState('2026-12-01');
  const [billingEnd, setBillingEnd] = useState('2026-12-31');
  const [generatingBilling, setGeneratingBilling] = useState(false);

  const loadSaasConsole = useCallback(async () => {
    if (!user || user.role !== 'SUPER_ADMIN') return;
    try {
      const [tRes, invRes] = await Promise.all([
        apiRequest<{ tenants: SaasTenantRecord[] }>('/super-admin/tenants'),
        apiRequest<{ invoices: SaasInvoiceRecord[] }>('/super-admin/billing/invoices'),
      ]);
      setTenants(tRes.tenants);
      setInvoices(invRes.invoices);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load super-admin data');
    }
  }, [user]);

  useEffect(() => {
    void loadSaasConsole();
  }, [loadSaasConsole]);

  async function handleProvisionTenant(e: React.FormEvent) {
    e.preventDefault();
    setProvisioning(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ school: { slug: string; name: string } }>(
        '/super-admin/tenants/provision',
        {
          method: 'POST',
          body: JSON.stringify({
            slug,
            name,
            shortName,
            board,
            primaryColor,
            city,
            state: stateName,
            adminFullName,
            adminPhone,
            adminPassword,
          }),
        }
      );
      setStatusMsg(
        `Provisioned tenant ${res.school.name} (${res.school.slug}.vidyasetu.in).`
      );
      await loadSaasConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tenant provisioning failed');
    } finally {
      setProvisioning(false);
    }
  }

  async function handleGenerateBilling() {
    setGeneratingBilling(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ invoicesCount: number }>(
        '/super-admin/billing/generate-monthly',
        {
          method: 'POST',
          body: JSON.stringify({
            billingPeriodStart: billingStart,
            billingPeriodEnd: billingEnd,
          }),
        }
      );
      setStatusMsg(
        `Generated ${res.invoicesCount} monthly SaaS invoices at ₹10/active student + 18% GST.`
      );
      await loadSaasConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SaaS billing failed');
    } finally {
      setGeneratingBilling(false);
    }
  }

  const initials = (shortName || name)
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Super Admin Tenant Provisioning &amp; SaaS Billing Console
          </h1>
          <p className="text-xs text-slate-500">
            Onboard white-label school tenants with live theme preview and bill ₹10/student/month + GST.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={billingStart}
            onChange={(e) => setBillingStart(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
          />
          <input
            type="date"
            value={billingEnd}
            onChange={(e) => setBillingEnd(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
          />
          <button
            type="button"
            disabled={generatingBilling || user?.role !== 'SUPER_ADMIN'}
            onClick={() => void handleGenerateBilling()}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-primary)' }}
          >
            <IndianRupee className="h-3.5 w-3.5" />
            {generatingBilling ? 'Generating...' : 'Bill ₹10/Student Monthly'}
          </button>
        </div>
      </div>

      {user && user.role !== 'SUPER_ADMIN' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Signed in as <strong>{user.role}</strong>. Sign in as Super Admin (
          <strong>9829011100</strong> / <code>Password@123</code>) to provision tenants or run SaaS billing.
        </div>
      )}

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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* New School Onboarding Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Plus className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
            <h2 className="text-sm font-bold text-slate-900">
              Onboard New School Tenant
            </h2>
          </div>

          <form onSubmit={handleProvisionTenant} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-slate-600">
                  Subdomain Slug
                </label>
                <input
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase())}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">
                  Brand Primary Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border border-slate-300"
                  />
                  <input
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder="Official School Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                placeholder="Short Name"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <input
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                placeholder="Board"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="State"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-3">
              <input
                required
                value={adminFullName}
                onChange={(e) => setAdminFullName(e.target.value)}
                placeholder="Principal / Admin Name"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                required
                value={adminPhone}
                onChange={(e) => setAdminPhone(e.target.value)}
                placeholder="Admin Mobile"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                required
                type="password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Initial Password"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={provisioning || user?.role !== 'SUPER_ADMIN'}
              className="w-full rounded-lg px-4 py-2.5 font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary)' }}
            >
              {provisioning ? 'Provisioning Tenant...' : 'Provision White-Label School'}
            </button>
          </form>
        </section>

        {/* Live White-Label Preview */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-slate-900">
            Live White-Label Portal Preview
          </h2>
          <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
            <div className="h-2 w-full" style={{ backgroundColor: primaryColor }} />
            <div className="flex items-center justify-between border-b border-slate-100 bg-white p-4">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold text-white"
                  style={{ backgroundColor: primaryColor }}
                >
                  {initials || 'SC'}
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    {shortName || name}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {slug}.vidyasetu.in &bull; {board}
                  </div>
                </div>
              </div>
              <span
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                style={{ backgroundColor: primaryColor }}
              >
                Pay Fees Online
              </span>
            </div>

            <div className="space-y-3 bg-slate-50 p-4 text-xs">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="font-semibold text-slate-900">{name}</div>
                <div className="text-slate-500">
                  {city}, {stateName} &bull; Admin: {adminFullName} ({adminPhone})
                </div>
              </div>
              <div
                className="rounded-lg p-3 text-white"
                style={{ backgroundColor: primaryColor }}
              >
                <div className="text-[11px] opacity-85">SaaS Subscription Estimate</div>
                <div className="mt-0.5 text-sm font-bold">
                  ₹10 / active student / month + 18% GST
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Provisioned Tenants & SaaS Invoices */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Building2 className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
            <h2 className="text-sm font-bold text-slate-900">
              Active School Tenants ({tenants.length})
            </h2>
          </div>
          <div className="space-y-2 text-xs">
            {tenants.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: t.primary_color }}
                  />
                  <div>
                    <div className="font-bold text-slate-900">{t.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {t.slug} &bull; {t.city}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold">
                    {t.active_students_count} students
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      enterSchoolAsSuperAdmin(t.slug, t.id);
                      router.push('/dashboard');
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:opacity-95"
                    style={{ backgroundColor: t.primary_color || 'var(--brand-primary)' }}
                  >
                    Manage Inside School
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Receipt className="h-4 w-4" style={{ color: 'var(--brand-primary)' }} />
            <h2 className="text-sm font-bold text-slate-900">
              Monthly ₹10/Student SaaS Invoices ({invoices.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-2.5 py-2">Invoice No</th>
                  <th className="px-2.5 py-2">School</th>
                  <th className="px-2.5 py-2 text-right">Students</th>
                  <th className="px-2.5 py-2 text-right">Total (+GST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-2.5 py-2 font-mono">{inv.invoice_no}</td>
                    <td className="px-2.5 py-2">{inv.school_slug}</td>
                    <td className="px-2.5 py-2 text-right font-mono">
                      {inv.active_students_count}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-bold">
                      {formatInr(inv.total_paise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
