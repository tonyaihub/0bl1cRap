import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const auditManifest: ModuleManifest = {
  id: 'audit',
  nameKey: 'navAudit',
  defaultName: 'Журнал змін',
  icon: 'History',
  route: 'audit',
  sheetName: 'AuditLog',
  schemaColumns: SHEET_COLUMNS.AuditLog,
  permissions: ['AuditLog'],
  defaultEnabled: true,
};
