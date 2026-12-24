import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const vacationsManifest: ModuleManifest = {
  id: 'vacations',
  nameKey: 'navVacations',
  defaultName: 'Відпустки',
  icon: 'Palmtree',
  route: 'vacations',
  sheetName: 'Vacations',
  schemaColumns: SHEET_COLUMNS.Vacations,
  permissions: ['Vacations'],
  defaultEnabled: true,
};
