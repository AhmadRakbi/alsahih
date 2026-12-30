import type { AppRuntimeConfig } from '@shared/runtime/contracts';
import { normalizeApiUrl } from '@shared/runtime/contracts';
import { createApiClient } from '@shared/api/client';
import { clearAuthSession, getStoredAuthToken, getStoredRefreshToken, storeAuthSession } from '@/lib/auth-session';

const FALLBACK_API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api';
const RUNTIME_API_URL_STORAGE_KEY = '__app_runtime_api_url__';

type RuntimeWindow = Window & {
  __APP_RUNTIME_CONFIG__?: AppRuntimeConfig;
};

function readRuntimeApiUrl() {
  if (typeof window === 'undefined') {
    return null;
  }

  const runtimeWindow = window as RuntimeWindow;
  const configuredApiUrl = normalizeApiUrl(runtimeWindow.__APP_RUNTIME_CONFIG__?.apiUrl);
  if (configuredApiUrl) {
    try {
      window.localStorage.setItem(RUNTIME_API_URL_STORAGE_KEY, configuredApiUrl);
    } catch {}

    return configuredApiUrl;
  }

  try {
    return normalizeApiUrl(window.localStorage.getItem(RUNTIME_API_URL_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function getApiUrl() {
  return readRuntimeApiUrl() ?? normalizeApiUrl(FALLBACK_API_URL) ?? 'http://localhost:3000/api';
}

export function getApiOrigin() {
  return getApiUrl().replace(/\/api\/?$/, '');
}

export const API_URL = FALLBACK_API_URL;
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

function handleUnauthorized() {
  if (typeof window === 'undefined') {
    return;
  }

  if (!window.location.pathname.startsWith('/login')) {
    window.location.assign('/login');
  }
}
const apiClient = createApiClient({
  getApiUrl,
  session: {
    getAccessToken: getStoredAuthToken,
    getRefreshToken: getStoredRefreshToken,
    storeSession: storeAuthSession,
    clearSession: clearAuthSession,
  },
  onUnauthorized: handleUnauthorized,
});

export async function apiRequest<T>(
  path: string,
  init?: RequestInit & { skipJson?: boolean; retryOnAuthFailure?: boolean },
): Promise<T> {
  return apiClient.request<T>(path, init);
}

export function apiGet<T>(path: string, init?: RequestInit) {
  return apiClient.get<T>(path, init);
}

export function apiPost<T>(path: string, body?: unknown, init?: RequestInit) {
  return apiClient.post<T>(path, body, init);
}

export function apiPatch<T>(path: string, body?: unknown, init?: RequestInit) {
  return apiClient.patch<T>(path, body, init);
}

export function apiDelete<T>(path: string, init?: RequestInit) {
  return apiClient.delete<T>(path, init);
}

export function apiUpload<T>(path: string, formData: FormData, init?: RequestInit) {
  return apiClient.upload<T>(path, formData, init);
}

export async function apiGetBlob(path: string, init?: RequestInit) {
  return apiClient.getBlob(path, init);
}

export async function probeBackend(timeoutMs = 3000) {
  return apiClient.probeBackend(timeoutMs);
}
