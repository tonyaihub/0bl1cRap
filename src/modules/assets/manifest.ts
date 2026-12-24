import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const assetsManifest: ModuleManifest = {
  id: 'assets',
  nameKey: 'navAssets',
  defaultName: 'Майно та доступи',
  icon: 'Package',
  route: 'assets',
  sheetName: 'Assets',
  schemaColumns: SHEET_COLUMNS.Assets,
  permissions: ['Assets'],
  defaultEnabled: true,
};
