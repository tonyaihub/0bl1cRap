import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const settingsManifest: ModuleManifest = {
  id: 'settings',
  nameKey: 'navSettings',
  defaultName: 'Довідники та налаштування',
  icon: 'Settings',
  route: 'settings',
  sheetName: 'Dictionaries',
  schemaColumns: SHEET_COLUMNS.Dictionaries,
  permissions: ['Dictionaries'],
  core: true,
  defaultEnabled: true,
};
