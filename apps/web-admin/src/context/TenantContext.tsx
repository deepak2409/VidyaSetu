'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  apiRequest,
  getImpersonatedSchoolId,
  getStoredToken,
  hexToRgbTuple,
  setImpersonatedSchoolId,
  setStoredToken,
} from '@/lib/api';
import { AuthUser, TenantBranding, UserRole } from '@/types';

const FALLBACK_TENANTS: Record<string, TenantBranding> = {
  stxavierjaipur: {
    id: '11111111-1111-4111-8111-111111111101',
    slug: 'stxavierjaipur',
    name: "St. Xavier's Senior Secondary School, Jaipur",
    shortName: "St. Xavier's Jaipur",
    tagline: 'Nihil Ultra — Nothing Beyond',
    board: 'CBSE',
    customDomain: 'portal.stxavierjaipur.edu.in',
    primaryColor: '#1E40AF',
    secondaryColor: '#0F172A',
    logoUrl: null,
    city: 'Jaipur',
    state: 'Rajasthan',
    academicYear: '2026-27',
  },
  msbsjaipur: {
    id: '11111111-1111-4111-8111-111111111102',
    slug: 'msbsjaipur',
    name: 'Mahaveer Swami Balika Shiksha Sansthan, Jaipur',
    shortName: 'MSBS Jaipur',
    tagline: 'Empowering Future Leaders',
    board: 'CBSE',
    customDomain: 'portal.msbsjaipur.edu.in',
    primaryColor: '#047857',
    secondaryColor: '#064E3B',
    logoUrl: null,
    city: 'Jaipur',
    state: 'Rajasthan',
    academicYear: '2026-27',
  },
};

interface TenantContextValue {
  subdomain: string;
  isRootHost: boolean;
  tenant: TenantBranding;
  user: AuthUser | null;
  authLoading: boolean;
  impersonatedSchoolId: string | null;
  setSubdomain: (nextSlug: string) => void;
  login: (phone: string, password: string, schoolSlug?: string) => Promise<void>;
  unifiedLogin: (
    identifier: string,
    passwordOrOtp: string,
    subdomainOverride?: string
  ) => Promise<{ role: UserRole; redirectPath: string }>;
  enterSchoolAsSuperAdmin: (schoolSlug: string, schoolId: string) => void;
  exitImpersonation: () => void;
  logout: () => void;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

function applyBrandVariables(primaryColor: string): void {
  if (typeof document === 'undefined') return;
  const rgb = hexToRgbTuple(primaryColor);
  const root = document.documentElement;
  root.style.setProperty('--brand-primary', primaryColor);
  root.style.setProperty('--brand-primary-rgb', rgb);
  root.style.setProperty('--brand-soft', `rgba(${rgb}, 0.08)`);
  root.style.setProperty('--brand-border', `rgba(${rgb}, 0.25)`);
}

export function TenantProvider({
  initialSubdomain,
  initialIsRootHost = false,
  initialTenant,
  children,
}: {
  initialSubdomain: string;
  initialIsRootHost?: boolean;
  initialTenant: TenantBranding | null;
  children: React.ReactNode;
}) {
  const [subdomain, setSubdomainState] = useState<string>(initialSubdomain);
  const [isRootHost, setIsRootHost] = useState<boolean>(initialIsRootHost);
  const [tenant, setTenant] = useState<TenantBranding>(
    initialTenant ||
      FALLBACK_TENANTS[initialSubdomain] ||
      FALLBACK_TENANTS.stxavierjaipur
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [impersonatedSchoolId, setImpersonatedSchoolIdState] = useState<string | null>(
    null
  );

  const resolveTenant = useCallback(async (slug: string) => {
    try {
      const data = await apiRequest<{ tenant: TenantBranding }>(
        `/public/tenant/${encodeURIComponent(slug)}`,
        { skipAuth: true }
      );
      setTenant(data.tenant);
      applyBrandVariables(data.tenant.primaryColor);
    } catch {
      const fb = FALLBACK_TENANTS[slug] || FALLBACK_TENANTS.stxavierjaipur;
      setTenant(fb);
      applyBrandVariables(fb.primaryColor);
    }
  }, []);

  useEffect(() => {
    applyBrandVariables(tenant.primaryColor);
  }, [tenant.primaryColor]);

  useEffect(() => {
    setImpersonatedSchoolIdState(getImpersonatedSchoolId());
    const token = getStoredToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    apiRequest<{ user: AuthUser }>('/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => {
        setStoredToken(null);
        setImpersonatedSchoolId(null);
        setImpersonatedSchoolIdState(null);
        setUser(null);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  const setSubdomain = useCallback(
    (nextSlug: string) => {
      const clean = nextSlug.trim().toLowerCase();
      if (!clean) return;
      document.cookie = `vidyasetu_tenant=${encodeURIComponent(clean)}; path=/; SameSite=Lax`;
      setIsRootHost(false);
      setSubdomainState(clean);
      void resolveTenant(clean);
    },
    [resolveTenant]
  );

  const login = useCallback(
    async (phone: string, password: string, schoolSlug?: string) => {
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
      }>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          phone,
          password,
          schoolSlug: schoolSlug || subdomain,
        }),
      });
      setStoredToken(res.token);
      setImpersonatedSchoolId(null);
      setImpersonatedSchoolIdState(null);
      setUser(res.user);
      if (schoolSlug && schoolSlug !== subdomain) {
        setSubdomain(schoolSlug);
      }
    },
    [subdomain, setSubdomain]
  );

  const unifiedLogin = useCallback(
    async (
      identifier: string,
      passwordOrOtp: string,
      subdomainOverride?: string
    ) => {
      const targetSubdomain = subdomainOverride ?? (isRootHost ? undefined : subdomain);
      const res = await apiRequest<{
        token: string;
        role: UserRole;
        redirectPath: string;
        user: AuthUser;
        school: { slug: string } | null;
      }>('/auth/unified-login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          subdomain: targetSubdomain,
          identifier,
          passwordOrOtp,
        }),
      });
      setStoredToken(res.token);
      setImpersonatedSchoolId(null);
      setImpersonatedSchoolIdState(null);
      setUser(res.user);
      if (res.school?.slug) {
        setSubdomain(res.school.slug);
      }
      return { role: res.role, redirectPath: res.redirectPath };
    },
    [isRootHost, subdomain, setSubdomain]
  );

  const enterSchoolAsSuperAdmin = useCallback(
    (schoolSlug: string, schoolId: string) => {
      setImpersonatedSchoolId(schoolId);
      setImpersonatedSchoolIdState(schoolId);
      setSubdomain(schoolSlug);
    },
    [setSubdomain]
  );

  const exitImpersonation = useCallback(() => {
    setImpersonatedSchoolId(null);
    setImpersonatedSchoolIdState(null);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setImpersonatedSchoolId(null);
    setImpersonatedSchoolIdState(null);
    setUser(null);
  }, []);

  return (
    <TenantContext.Provider
      value={{
        subdomain,
        isRootHost,
        tenant,
        user,
        authLoading,
        impersonatedSchoolId,
        setSubdomain,
        login,
        unifiedLogin,
        enterSchoolAsSuperAdmin,
        exitImpersonation,
        logout,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used inside TenantProvider');
  }
  return ctx;
}
