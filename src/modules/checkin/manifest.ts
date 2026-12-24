import { ModuleManifest } from '../../core/types';
import { SHEET_COLUMNS } from '../../core/schemas';

export const checkinManifest: ModuleManifest = {
  id: 'checkin',
  nameKey: 'navCheckIn',
  defaultName: 'Щоденна відмітка',
  icon: 'ClipboardCheck',
  route: 'checkin',
  sheetName: 'DailyLogs',
  schemaColumns: SHEET_COLUMNS.DailyLogs,
  permissions: ['DailyLogs'],
  defaultEnabled: true,
};
