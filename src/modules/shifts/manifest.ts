import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const shiftsManifest: ModuleManifest = {
  id: 'shifts',
  nameKey: 'navShifts',
  defaultName: 'Графік',
  icon: 'CalendarDays',
  route: 'shifts',
  sheetName: 'Shifts',
  schemaColumns: SHEET_COLUMNS.Shifts,
  permissions: ['Shifts'],
  defaultEnabled: true,
};
