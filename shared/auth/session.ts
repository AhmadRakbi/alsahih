import type { AuthUser, ClientPlatform } from './types';

export const AUTH_STORAGE_KEYS = {
  accessToken: 'alsahih.accessToken',
  refreshToken: 'alsahih.refreshToken',
  sessionId: 'alsahih.sessionId',
  user: 'alsahih.user',
} as const;

export function detectClientPlatform(userAgent = ''): ClientPlatform {
  const agent = userAgent.toLowerCase();
  if (agent.includes('android') || agent.includes('iphone') || agent.includes('mobile')) {
    return 'MOBILE';
  }
  if (agent.includes('ipad') || agent.includes('tablet')) {
    return 'TABLET';
  }
  if (agent.includes('webview') || agent.includes('desktop')) {
    return 'DESKTOP';
  }
  return 'WEB';
}

export function serializeAuthUser(user?: AuthUser | null) {
  if (!user) {
    return null;
  }

  return JSON.stringify(user);
}

export function parseStoredAuthUser(value?: string | null): AuthUser | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = JSON.parse(value) as Partial<AuthUser>;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.username !== 'string') {
      return null;
    }

    return {
      id: parsed.id,
      username: parsed.username,
      fullName: parsed.fullName ?? null,
      roles: Array.isArray(parsed.roles) ? parsed.roles.filter((role): role is string => typeof role === 'string') : [],
      permissions: normalizePermissionPayload(parsed.permissions),
      operatorId: parsed.operatorId ?? null,
    };
  } catch {
    return null;
  }
}

export function decodeAuthUserFromToken(token?: string | null): AuthUser | null {
  if (!token) {
    return null;
  }

  const [, payload] = token.split('.');
  if (!payload) {
    return null;
  }

  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    const id = typeof parsed.sub === 'string' ? parsed.sub : typeof parsed.id === 'string' ? parsed.id : null;
    const username = typeof parsed.username === 'string' ? parsed.username : null;
    if (!id || !username) {
      return null;
    }

    return {
      id,
      username,
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : null,
      roles: Array.isArray(parsed.roles) ? parsed.roles.filter((role): role is string => typeof role === 'string') : [],
      permissions: normalizePermissionPayload(parsed.permissions),
      operatorId: typeof parsed.operatorId === 'string' ? parsed.operatorId : null,
    };
  } catch {
    return null;
  }
}

function normalizePermissionPayload(raw: unknown): Record<string, string[]> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const normalized: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) {
      normalized[key] = value.filter((item): item is string => typeof item === 'string');
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : null;
}
