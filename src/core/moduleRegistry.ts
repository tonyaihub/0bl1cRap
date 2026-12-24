import { ModuleManifest } from './types';
import { dashboardManifest } from '../modules/dashboard/manifest';
import { checkinManifest } from '../modules/checkin/manifest';
import { employeesManifest } from '../modules/employees/manifest';
import { shiftsManifest } from '../modules/shifts/manifest';
import { assetsManifest } from '../modules/assets/manifest';
import { vacationsManifest } from '../modules/vacations/manifest';
import { auditManifest } from '../modules/audit/manifest';
import { adminManifest } from '../modules/admin/manifest';
import { settingsManifest } from '../modules/settings/manifest';

export const MODULE_REGISTRY: ModuleManifest[] = [
  dashboardManifest,
  checkinManifest,
  employeesManifest,
  shiftsManifest,
  assetsManifest,
  vacationsManifest,
  auditManifest,
  adminManifest,
  settingsManifest,
];

export function isModuleEnabled(enabledModules: Record<string, boolean>, manifest: ModuleManifest): boolean {
  if (manifest.core) return true;
  if (manifest.id in enabledModules) {
    return Boolean(enabledModules[manifest.id]);
  }
  return manifest.defaultEnabled;
}
