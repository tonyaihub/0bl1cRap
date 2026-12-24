import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const employeesManifest: ModuleManifest = {
  id: 'employees',
  nameKey: 'navEmployees',
  defaultName: 'Персонал',
  icon: 'Users',
  route: 'employees',
  sheetName: 'Employees',
  schemaColumns: SHEET_COLUMNS.Employees,
  permissions: ['Employees'],
  defaultEnabled: true,
};
