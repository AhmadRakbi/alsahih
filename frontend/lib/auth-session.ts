import {
  AUTH_STORAGE_KEYS,
  decodeAuthUserFromToken,
  parseStoredAuthUser,
  serializeAuthUser,
} from '@shared/auth/session';
import type { AuthSessionBundle, AuthUser } from '@shared/auth/types';

export type StoredAuthUser = AuthUser;

export function getStoredAuthToken() {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.localStorage.getItem(AUTH_STORAGE_KEYS.accessToken);
}

export function getStoredRefreshToken() {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.localStorage.getItem(AUTH_STORAGE_KEYS.refreshToken);
}

export function getStoredSessionId() {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.localStorage.getItem(AUTH_STORAGE_KEYS.sessionId);
}

export function getStoredAuthUser(): StoredAuthUser | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const serializedUser = window.localStorage.getItem(AUTH_STORAGE_KEYS.user);
  const parsedUser = parseStoredAuthUser(serializedUser);
  if (serializedUser && !parsedUser) {
    window.localStorage.removeItem(AUTH_STORAGE_KEYS.user);
  }

  if (parsedUser) {
    return parsedUser;
  }

  const token = getStoredAuthToken();
  if (!token) {
    return null;
  }

  return decodeAuthUserFromToken(token);
}

export function storeAuthSession(bundle: AuthSessionBundle) {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.setItem(AUTH_STORAGE_KEYS.accessToken, bundle.accessToken);

  if (bundle.refreshToken) {
    window.localStorage.setItem(AUTH_STORAGE_KEYS.refreshToken, bundle.refreshToken);
  } else {
    window.localStorage.removeItem(AUTH_STORAGE_KEYS.refreshToken);
  }

  if (bundle.sessionId) {
    window.localStorage.setItem(AUTH_STORAGE_KEYS.sessionId, bundle.sessionId);
  } else {
    window.localStorage.removeItem(AUTH_STORAGE_KEYS.sessionId);
  }

  const serializedUser = serializeAuthUser(bundle.user);
  if (serializedUser) {
    window.localStorage.setItem(AUTH_STORAGE_KEYS.user, serializedUser);
  } else {
    window.localStorage.removeItem(AUTH_STORAGE_KEYS.user);
  }
}

export function clearAuthSession() {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.removeItem(AUTH_STORAGE_KEYS.accessToken);
  window.localStorage.removeItem(AUTH_STORAGE_KEYS.refreshToken);
  window.localStorage.removeItem(AUTH_STORAGE_KEYS.sessionId);
  window.localStorage.removeItem(AUTH_STORAGE_KEYS.user);
}
