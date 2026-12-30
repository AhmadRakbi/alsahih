import { PermissionAction } from '@/lib/types';
import { getStoredAuthUser } from '@/lib/auth';

export type UiPermissionMap = Record<string, PermissionAction[]>;

export const defaultAdminPermissions: UiPermissionMap = {
  '*': ['view', 'create', 'approve', 'cancel', 'export', 'print'],
};

export function loadPermissionMap(): UiPermissionMap {
  const emptyPermissions: UiPermissionMap = {};

  if (typeof window === 'undefined') {
    return emptyPermissions;
  }

  const storedUser = getStoredAuthUser();

  const fromUserPayload = normalizePermissionMap(storedUser?.permissions);
  if (fromUserPayload) {
    return fromUserPayload;
  }

  const roles = (storedUser?.roles ?? []).map((role) => role.trim().toUpperCase());
  if (roles.includes('ADMIN')) {
    return defaultAdminPermissions;
  }

  return emptyPermissions;
}

export function canAccess(
  permissionMap: UiPermissionMap,
  prefix: string | undefined,
  action: PermissionAction,
) {
  if (!prefix) return true;

  const wildcardActions = permissionMap['*'] ?? [];
  if (wildcardActions.includes(action)) {
    return true;
  }

  const scopedActions = permissionMap[prefix] ?? [];
  return scopedActions.includes(action);
}

function normalizePermissionMap(raw: unknown): UiPermissionMap | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const normalized: UiPermissionMap = {};
  const allowedActions = new Set<PermissionAction>([
    'view',
    'create',
    'approve',
    'cancel',
    'export',
    'print',
  ]);

  for (const [prefix, actions] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof prefix !== 'string' || !Array.isArray(actions)) {
      continue;
    }

    const normalizedActions = actions
      .map((action) => (typeof action === 'string' ? action.trim().toLowerCase() : ''))
      .filter((action): action is PermissionAction => allowedActions.has(action as PermissionAction));

    if (normalizedActions.length === 0) {
      continue;
    }

    normalized[prefix] = Array.from(new Set(normalizedActions));
  }

  return Object.keys(normalized).length > 0 ? normalized : null;
}
