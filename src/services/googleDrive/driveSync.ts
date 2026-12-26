import { AppSettings, ProjectSheetKey, SheetName } from '../../core/types';
import {
  isAppsScriptUrl,
  normalizeAppsScriptUrl,
  readAppsScriptTable,
  writeAppsScriptTable,
} from './appsScriptClient';

/**
 * Соответствие коллекций StaffSystem и листов таблицы на Google Диске.
 * Пользователи → users, майно → maino, отпуска → vacation,
 * дежурства и дневные работы → work, локации → loc.
 * Остальные коллекции в таблицы не выгружаются.
 */
const SHEET_TO_PROJECT_SHEET: Partial<Record<SheetName, ProjectSheetKey>> = {
  Employees: 'users',
  Assets: 'maino',
  Vacations: 'vacation',
  Shifts: 'work',
  DailyLogs: 'work',
  Locations: 'loc',
};

export function projectSheetFor(sheet: SheetName): ProjectSheetKey | null {
  return SHEET_TO_PROJECT_SHEET[sheet] ?? null;
}

/** Возвращает адрес скрипта, если подключение настроено. */
function driveUrl(settings: AppSettings): string | null {
  if (settings.projectSheets?.autoSync === false) return null;
  const url = normalizeAppsScriptUrl(settings.appsScriptUrl);
  if (!url || !isAppsScriptUrl(url)) return null;
  return url;
}

/** Готовит строку для таблицы: убирает pinCode, добавляет вид записи для листа work. */
export function toDriveRow(
  sheet: SheetName,
  record: Record<string, unknown>
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === 'pinCode' || key === 'serverUpdatedAt') continue;
    row[key] = value;
  }
  if (sheet === 'Shifts') row.kind = 'shift';
  if (sheet === 'DailyLogs') row.kind = 'daily';
  return row;
}

/** Записывает строку в таблицу Диска. Ошибки не мешают сохранению в базу. */
export async function syncRecordToDrive(
  settings: AppSettings,
  sheet: SheetName,
  record: Record<string, unknown>
): Promise<void> {
  const target = projectSheetFor(sheet);
  const url = target ? driveUrl(settings) : null;
  if (!target || !url) return;
  try {
    await writeAppsScriptTable(url, target, [toDriveRow(sheet, record)]);
  } catch (err) {
    console.warn(`[Drive] Не вдалося записати ${sheet}/${String(record.id)}:`, err);
  }
}

/** Записывает несколько строк в таблицу Диска. */
export async function syncRecordsToDrive(
  settings: AppSettings,
  sheet: SheetName,
  records: Array<Record<string, unknown>>
): Promise<void> {
  if (records.length === 0) return;
  const target = projectSheetFor(sheet);
  const url = target ? driveUrl(settings) : null;
  if (!target || !url) return;
  try {
    await writeAppsScriptTable(url, target, records.map((rec) => toDriveRow(sheet, rec)));
  } catch (err) {
    console.warn(`[Drive] Не вдалося записати ${records.length} рядків ${sheet}:`, err);
  }
}

/** Удаляет несколько строк из таблицы Диска по id. */
export async function removeRecordsFromDrive(
  settings: AppSettings,
  sheet: SheetName,
  ids: string[]
): Promise<void> {
  if (ids.length === 0) return;
  const target = projectSheetFor(sheet);
  const url = target ? driveUrl(settings) : null;
  if (!target || !url) return;
  try {
    const idSet = new Set(ids.map(String));
    const rows = await readAppsScriptTable(url, target);
    const remaining = rows.filter((row) => !idSet.has(String(row.id)));
    if (remaining.length === rows.length) return;
    await writeAppsScriptTable(url, target, remaining, true);
  } catch (err) {
    console.warn(`[Drive] Не вдалося видалити ${ids.length} рядків ${sheet}:`, err);
  }
}

/** Удаляет строку из таблицы Диска по id. */
export async function removeRecordFromDrive(
  settings: AppSettings,
  sheet: SheetName,
  id: string
): Promise<void> {
  await removeRecordsFromDrive(settings, sheet, [id]);
}
