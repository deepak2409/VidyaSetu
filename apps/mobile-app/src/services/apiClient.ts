import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { AuthUser, SchoolTheme } from '../types/models';

export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1'
).replace(/\/$/, '');

const TOKEN_KEY = 'vidyasetu_mobile_jwt';
let memoryToken: string | null = null;

export async function getAuthToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      memoryToken = window.localStorage.getItem(TOKEN_KEY);
      return memoryToken;
    }
    memoryToken = await SecureStore.getItemAsync(TOKEN_KEY);
    return memoryToken;
  } catch {
    return memoryToken;
  }
}

export async function setAuthToken(token: string | null): Promise<void> {
  memoryToken = token;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (token) window.localStorage.setItem(TOKEN_KEY, token);
      else window.localStorage.removeItem(TOKEN_KEY);
      return;
    }
    if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    // Non-fatal secure store failure
  }
}

export class ApiHttpError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const token = skipAuth ? null : await getAuthToken();

  const reqHeaders: Record<string, string> = {
    ...(headers as Record<string, string> | undefined),
  };

  if (!reqHeaders['Content-Type'] && typeof rest.body === 'string') {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const url = `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, {
    ...rest,
    headers: reqHeaders,
  });

  if (!response.ok) {
    let payload: { error?: string } | null = null;
    try {
      payload = (await response.json()) as { error?: string };
    } catch {
      payload = null;
    }
    throw new ApiHttpError(
      payload?.error || `API request failed (${response.status})`,
      response.status,
      payload
    );
  }

  return (await response.json()) as T;
}

export async function loginMobileUser(
  phone: string,
  password: string,
  schoolSlug = 'stxavierjaipur'
): Promise<{
  token: string;
  user: AuthUser;
  school: {
    id: string;
    slug: string;
    name: string;
    primaryColor: string;
    secondaryColor: string;
  } | null;
}> {
  const data = await apiFetch<{
    token: string;
    user: AuthUser;
    school: {
      id: string;
      slug: string;
      name: string;
      primaryColor: string;
      secondaryColor: string;
    } | null;
  }>('/auth/login', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({ phone, password, schoolSlug }),
  });

  await setAuthToken(data.token);
  return data;
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

/**
 * Computes straight-line distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getSchoolPrimaryColor(school: SchoolTheme | null): string {
  return school?.primary_color || '#1E40AF';
}
