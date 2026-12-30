import type { AuthSessionBundle } from '../auth/types';

type SessionAdapter = {
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  storeSession: (bundle: AuthSessionBundle) => void;
  clearSession: () => void;
};

type ApiClientOptions = {
  getApiUrl: () => string;
  session: SessionAdapter;
  onUnauthorized?: () => void;
};

type RequestOptions = RequestInit & {
  skipJson?: boolean;
  retryOnAuthFailure?: boolean;
};

export function createApiClient(options: ApiClientOptions) {
  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    const { skipJson, retryOnAuthFailure = true, ...requestInit } = init;
    const response = await send(path, requestInit);

    if (response.status === 401 && retryOnAuthFailure && (await refreshSession())) {
      return request<T>(path, { ...init, retryOnAuthFailure: false });
    }

    if (response.status === 401) {
      options.session.clearSession();
      options.onUnauthorized?.();
    }

    if (!response.ok) {
      throw new Error(await resolveErrorMessage(response));
    }

    if (skipJson || response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  async function send(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    const token = options.session.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    return fetch(buildUrl(path), {
      ...init,
      headers,
    });
  }

  async function refreshSession() {
    const refreshToken = options.session.getRefreshToken();
    if (!refreshToken) {
      return false;
    }

    try {
      const response = await fetch(buildUrl('/auth/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) {
        return false;
      }

      options.session.storeSession((await response.json()) as AuthSessionBundle);
      return true;
    } catch {
      return false;
    }
  }

  function buildUrl(path: string) {
    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    return `${options.getApiUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  }

  return {
    request,
    get: <T>(path: string, init?: RequestInit) => request<T>(path, { ...init, method: 'GET' }),
    post: <T>(path: string, body?: unknown, init?: RequestInit) =>
      request<T>(path, { ...init, method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) }),
    patch: <T>(path: string, body?: unknown, init?: RequestInit) =>
      request<T>(path, { ...init, method: 'PATCH', body: JSON.stringify(body ?? {}) }),
    delete: <T>(path: string, init?: RequestInit) => request<T>(path, { ...init, method: 'DELETE' }),
    upload: <T>(path: string, formData: FormData, init?: RequestInit) =>
      request<T>(path, { ...init, method: 'POST', body: formData }),
    getBlob: async (path: string, init?: RequestInit) => {
      const response = await send(path, { ...init, method: 'GET' });
      if (!response.ok) {
        throw new Error(await resolveErrorMessage(response));
      }
      return response.blob();
    },
    probeBackend: async (timeoutMs = 3000) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(buildUrl('/health'), {
          signal: controller.signal,
        });
        return response.ok;
      } catch {
        return false;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

async function resolveErrorMessage(response: Response) {
  try {
    const payload = await response.json();
    const message = extractPayloadMessage(payload);
    if (message) {
      return message;
    }
  } catch {}

  return response.statusText || `Request failed with status ${response.status}`;
}

function extractPayloadMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const directMessage = normalizeMessage(record.message);
  if (directMessage) {
    return directMessage;
  }

  const nestedError = record.error;
  if (typeof nestedError === 'string' && nestedError.trim()) {
    return nestedError;
  }

  if (nestedError && typeof nestedError === 'object') {
    return normalizeMessage((nestedError as Record<string, unknown>).message);
  }

  return null;
}

function normalizeMessage(message: unknown): string | null {
  if (typeof message === 'string' && message.trim()) {
    return message;
  }

  if (Array.isArray(message) && message.length > 0) {
    const joined = message
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .join(', ');

    return joined || null;
  }

  return null;
}
