import { getStoredAuthUser, type StoredAuthUser } from '@/lib/auth-session';

export { getStoredAuthUser };
export type { StoredAuthUser };

export function getCurrentRoles() {
  return getStoredAuthUser()?.roles ?? [];
}

export function hasRole(roleCode: string) {
  return getCurrentRoles().includes(roleCode);
}
