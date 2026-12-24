import { CurrentSession, ModuleKey, PermissionScope, RolePermission } from './types';
import { parseCsvIds } from './utils';

export interface EffectivePermission {
  scope: PermissionScope;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canArchive: boolean;
  canExport: boolean;
  canManage: boolean;
}

const DENY_ALL: EffectivePermission = {
  scope: 'own',
  canView: false,
  canCreate: false,
  canEdit: false,
  canArchive: false,
  canExport: false,
  canManage: false,
};

export function getModulePermission(
  permissions: RolePermission[],
  roleKey: string,
  moduleKey: ModuleKey
): EffectivePermission {
  const match = permissions.find(
    (p) => !p.isArchived && p.roleKey === roleKey && p.moduleKey === moduleKey
  );
  if (!match) {
    if (roleKey === 'admin') {
      return {
        scope: 'all',
        canView: true,
        canCreate: true,
        canEdit: true,
        canArchive: true,
        canExport: true,
        canManage: true,
      };
    }
    return DENY_ALL;
  }
  return {
    scope: match.scope,
    canView: match.canView,
    canCreate: match.canCreate,
    canEdit: match.canEdit,
    canArchive: match.canArchive,
    canExport: match.canExport,
    canManage: match.canManage,
  };
}

export function getAllowedLocationIdSet(allowedLocationIdsRaw: string, allLocationIds: string[]): Set<string> {
  const parsed = parseCsvIds(allowedLocationIdsRaw);
  if (parsed.includes('*')) {
    return new Set(allLocationIds);
  }
  return new Set(parsed);
}

export function canAccessEmployeeByScope(
  session: CurrentSession,
  scope: PermissionScope,
  targetEmployeeId: string,
  targetAllowedLocations: string,
  allLocationIds: string[]
): boolean {
  if (scope === 'all') return true;
  if (scope === 'own') return targetEmployeeId === session.employeeId;
  // scope === 'location'
  if (targetEmployeeId === session.employeeId) return true;
  const userLocs = getAllowedLocationIdSet(session.allowedLocationIds, allLocationIds);
  const targetLocs = getAllowedLocationIdSet(targetAllowedLocations, allLocationIds);
  for (const id of targetLocs) {
    if (userLocs.has(id)) return true;
  }
  return false;
}
