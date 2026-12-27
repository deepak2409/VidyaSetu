import type { Metadata } from 'next';
import { headers } from 'next/headers';
import React from 'react';
import { RoleSidebarLayout } from '@/components/RoleSidebarLayout';
import { TenantHeader } from '@/components/TenantHeader';
import { TenantProvider } from '@/context/TenantContext';
import { API_BASE_URL, hexToRgbTuple } from '@/lib/api';
import { TenantBranding } from '@/types';
import './globals.css';

export const metadata: Metadata = {
  title: 'VidyaSetu School Operating System',
  description: 'Multi-tenant Indian School ERP, Payments, NEP 2020 HPC, and Operations Admin',
};

const SSR_COLOR_FALLBACKS: Record<string, string> = {
  stxavierjaipur: '#1E40AF',
  msbsjaipur: '#047857',
};

async function fetchInitialTenant(subdomain: string): Promise<TenantBranding | null> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/public/tenant/${encodeURIComponent(subdomain)}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { tenant?: TenantBranding };
    return data.tenant || null;
  } catch {
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hdrs = await headers();
  const subdomain = hdrs.get('x-tenant-subdomain') || 'stxavierjaipur';
  const isRootHost = hdrs.get('x-is-root-host') === 'true';
  const initialTenant = await fetchInitialTenant(subdomain);
  const primaryColor =
    initialTenant?.primaryColor ||
    SSR_COLOR_FALLBACKS[subdomain] ||
    '#1E40AF';
  const rgb = hexToRgbTuple(primaryColor);

  const cssVars = {
    '--brand-primary': primaryColor,
    '--brand-primary-rgb': rgb,
    '--brand-soft': `rgba(${rgb}, 0.08)`,
    '--brand-border': `rgba(${rgb}, 0.25)`,
  } as React.CSSProperties;

  return (
    <html lang="en" style={cssVars}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <TenantProvider
          initialSubdomain={subdomain}
          initialIsRootHost={isRootHost}
          initialTenant={initialTenant}
        >
          <TenantHeader />
          <RoleSidebarLayout>{children}</RoleSidebarLayout>
        </TenantProvider>
      </body>
    </html>
  );
}
