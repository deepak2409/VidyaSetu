import { NextRequest, NextResponse } from 'next/server';

const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'api', 'admin', 'localhost']);

/**
 * Extracts tenant subdomain from *.localhost:3000 or *.vidyasetu.in hosts.
 */
export function parseTenantSubdomain(hostHeader: string | null): string | null {
  if (!hostHeader) return null;
  const hostname = hostHeader.split(':')[0].toLowerCase().trim();

  if (hostname.endsWith('.localhost')) {
    const sub = hostname.slice(0, -'.localhost'.length);
    if (sub && !RESERVED_SUBDOMAINS.has(sub)) return sub;
  }

  if (hostname.endsWith('.vidyasetu.in')) {
    const sub = hostname.slice(0, -'.vidyasetu.in'.length);
    if (sub && !RESERVED_SUBDOMAINS.has(sub)) return sub;
  }

  return null;
}

export function middleware(req: NextRequest) {
  const host = req.headers.get('host');
  const hostSubdomain = parseTenantSubdomain(host);
  const queryTenant = req.nextUrl.searchParams.get('tenant')?.toLowerCase().trim() || null;
  const cookieTenant = req.cookies.get('vidyasetu_tenant')?.value?.toLowerCase().trim() || null;

  const isRootHost = !hostSubdomain && !queryTenant;
  const subdomain = hostSubdomain || queryTenant || cookieTenant || 'stxavierjaipur';

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-tenant-subdomain', subdomain);
  requestHeaders.set('x-is-root-host', isRootHost ? 'true' : 'false');

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (queryTenant || hostSubdomain) {
    response.cookies.set('vidyasetu_tenant', subdomain, {
      path: '/',
      sameSite: 'lax',
    });
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
