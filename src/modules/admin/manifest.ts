import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const adminManifest: ModuleManifest = {
  id: 'admin',
  nameKey: 'navAdmin',
  defaultName: 'Адмін-панель',
  icon: 'ShieldCheck',
  route: 'admin',
  sheetName: 'RolePermissions',
  schemaColumns: SHEET_COLUMNS.RolePermissions,
  permissions: ['AdminPanel', 'RolePermissions', 'UsersRoles'],
  defaultEnabled: true,
};
