import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const dashboardManifest: ModuleManifest = {
  id: 'dashboard',
  nameKey: 'navDashboard',
  defaultName: 'Дашборд',
  icon: 'LayoutDashboard',
  route: 'dashboard',
  sheetName: 'Locations',
  schemaColumns: SHEET_COLUMNS.Locations,
  permissions: ['Dashboard', 'Locations', 'LocationAssignments'],
  core: true,
  defaultEnabled: true,
};
