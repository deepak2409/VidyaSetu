export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1'
).replace(/\/$/, '');

const TOKEN_STORAGE_KEY = 'vidyasetu_jwt_token';
const IMPERSONATE_STORAGE_KEY = 'vidyasetu_impersonate_school_id';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function getImpersonatedSchoolId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(IMPERSONATE_STORAGE_KEY);
}

export function setImpersonatedSchoolId(schoolId: string | null): void {
  if (typeof window === 'undefined') return;
  if (schoolId) {
    window.localStorage.setItem(IMPERSONATE_STORAGE_KEY, schoolId);
  } else {
    window.localStorage.removeItem(IMPERSONATE_STORAGE_KEY);
  }
}

export function hexToRgbTuple(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '30, 64, 175';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '30, 64, 175';
  return `${r}, ${g}, ${b}`;
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const token = skipAuth ? null : getStoredToken();
  const impersonateSchoolId = skipAuth ? null : getImpersonatedSchoolId();

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && typeof rest.body === 'string') {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (impersonateSchoolId && !mergedHeaders.has('X-Impersonate-School-Id')) {
    mergedHeaders.set('X-Impersonate-School-Id', impersonateSchoolId);
  }

  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, {
    ...rest,
    headers: mergedHeaders,
  });

  if (!response.ok) {
    let errData: { error?: string } | null = null;
    try {
      errData = (await response.json()) as { error?: string };
    } catch {
      errData = null;
    }
    throw new ApiError(
      errData?.error || `Request failed with status ${response.status}`,
      response.status,
      errData
    );
  }

  return (await response.json()) as T;
}

export async function downloadAuthorizedFile(
  path: string,
  fileName: string
): Promise<void> {
  const token = getStoredToken();
  const impersonateSchoolId = getImpersonatedSchoolId();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (impersonateSchoolId) headers['X-Impersonate-School-Id'] = impersonateSchoolId;

  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, { headers });
  if (!response.ok) {
    let errMsg = `Download failed (${response.status})`;
    try {
      const json = (await response.json()) as { error?: string };
      if (json.error) errMsg = json.error;
    } catch {
      // ignore non-json error
    }
    throw new ApiError(errMsg, response.status);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
