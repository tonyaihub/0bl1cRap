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

/** Колонки листа «Особовий склад» в нужном порядке. */
export const EMPLOYEE_SHEET_COLUMNS = [
  'id',
  'ПІБ',
  'Позивний',
  'Звання',
  'Посада',
  'Телефон',
  'Email',
  'Відділ',
  'Дата народження',
  'Дата прийому до підрозділу',
  'Примітки',
] as const;

export interface DriveSyncOptions {
  /** Название подразделения по его id (для колонки «Відділ»). */
  departmentLabel?: (departmentId: string) => string;
}

/** Возвращает адрес скрипта, если подключение настроено. */
function driveUrl(settings: AppSettings): string | null {
  if (settings.projectSheets?.autoSync === false) return null;
  const url = normalizeAppsScriptUrl(settings.appsScriptUrl);
  if (!url || !isAppsScriptUrl(url)) return null;
  return url;
}

/** id сотрудника для листа: N001, N002… из табельного номера (code). */
export function employeeSheetId(record: Record<string, unknown>): string {
  const code = String(record.code ?? '').trim();
  const codeDigits = code.match(/\d+/);
  if (codeDigits) return `N${codeDigits[0].padStart(3, '0')}`;
  const recordId = String(record.id ?? '').trim();
  const idDigits = recordId.match(/\d+/);
  if (idDigits) return `N${idDigits[0].padStart(3, '0')}`;
  return code || recordId;
}

/** Строка для листа «Особовий склад»: только нужные колонки и их порядок. */
export function toEmployeeDriveRow(
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  const departmentId = String(record.departmentId ?? '');
  const departmentName =
    departmentId && options?.departmentLabel ? options.departmentLabel(departmentId) : '';
  return {
    id: employeeSheetId(record),
    'ПІБ': String(record.fullName ?? ''),
    'Позивний': String(record.callsign ?? ''),
    'Звання': String(record.rank ?? ''),
    'Посада': String(record.roleTitle ?? ''),
    'Телефон': String(record.phone ?? ''),
    'Email': String(record.email ?? ''),
    'Відділ': departmentName || departmentId,
    'Дата народження': String(record.birthDate ?? ''),
    'Дата прийому до підрозділу': String(record.hireDate ?? ''),
    'Примітки': String(record.notes ?? ''),
  };
}

/** Готовит строку для таблицы: убирает pinCode, добавляет вид записи для листа work. */
export function toDriveRow(
  sheet: SheetName,
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  if (sheet === 'Employees') return toEmployeeDriveRow(record, options);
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
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Promise<void> {
  const target = projectSheetFor(sheet);
  const url = target ? driveUrl(settings) : null;
  if (!target || !url) return;
  try {
    await writeAppsScriptTable(url, target, [toDriveRow(sheet, record, options)]);
  } catch (err) {
    console.warn(`[Drive] Не вдалося записати ${sheet}/${String(record.id)}:`, err);
  }
}

/** Записывает несколько строк в таблицу Диска. */
export async function syncRecordsToDrive(
  settings: AppSettings,
  sheet: SheetName,
  records: Array<Record<string, unknown>>,
  options?: DriveSyncOptions
): Promise<void> {
  if (records.length === 0) return;
  const target = projectSheetFor(sheet);
  const url = target ? driveUrl(settings) : null;
  if (!target || !url) return;
  try {
    await writeAppsScriptTable(url, target, records.map((rec) => toDriveRow(sheet, rec, options)));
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
