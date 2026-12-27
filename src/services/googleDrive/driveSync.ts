import { AppSettings, DictType, ProjectSheetKey, SheetName } from '../../core/types';
import {
  isAppsScriptUrl,
  normalizeAppsScriptUrl,
  readAppsScriptTable,
  writeAppsScriptTable,
} from './appsScriptClient';

/**
 * Соответствие коллекций StaffSystem и вкладок таблицы на Google Диске.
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

/** Колонки вкладки «Особовий склад» в нужном порядке. */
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

/** Колонки вкладки «Майно». */
export const ASSET_SHEET_COLUMNS = [
  'id',
  'Назва',
  'Категорія',
  'Серійний номер',
  'Видав',
  'Прийняв',
  'Локація',
  'Стан',
  'Статус',
  'Дата видачі',
  'Дата повернення',
] as const;

/** Колонки вкладки «Відпустки». */
export const VACATION_SHEET_COLUMNS = [
  'id',
  'Співробітник',
  'Тип відпустки',
  'Дата початку',
  'Дата закінчення',
  'Кількість днів',
  'Статус',
  'Примітки',
] as const;

/** Колонки вкладки «Графік робіт» (зміни та денні роботи). */
export const WORK_SHEET_COLUMNS = [
  'id',
  'Тип запису',
  'Співробітник',
  'Дата',
  'Вид зайнятості',
  'Вид дії',
  'Локація',
  'Початок',
  'Кінець',
  'Годин',
  'Статус',
  'Примітки',
] as const;

/** Колонки вкладки «Локації». */
export const LOCATION_SHEET_COLUMNS = [
  'id',
  'Код',
  'Назва',
  'Тип',
  'Статус',
  'Адреса',
  'Опис',
  'Керівник',
  'Дозволені дії',
] as const;

const ASSET_STATUS_LABELS: Record<string, string> = {
  assigned: 'Видано',
  returned: 'Повернуто',
  maintenance: 'На ремонті / ТО',
  lost: 'Втрачено',
};

const ASSET_CONDITION_LABELS: Record<string, string> = {
  new: 'Нове',
  good: 'Хороший',
  fair: 'Задовільний',
  damaged: 'Пошкоджено',
};

const VACATION_TYPE_LABELS: Record<string, string> = {
  annual: 'Щорічна',
  unpaid: 'Без збереження',
  study: 'Навчальна',
  additional: 'Додаткова',
  other: 'Інша',
};

const VACATION_STATUS_LABELS: Record<string, string> = {
  planned: 'Заплановано',
  approved: 'Затверджено',
  active: 'Зараз у відпустці',
  completed: 'Завершено',
  cancelled: 'Скасовано',
};

const SHIFT_STATUS_LABELS: Record<string, string> = {
  planned: 'Заплановано',
  confirmed: 'Підтверджено',
  completed: 'Завершено',
  cancelled: 'Скасовано',
};

const DAILY_STATUS_LABELS: Record<string, string> = {
  in_progress: 'В роботі',
  completed: 'Завершено',
};

const LOCATION_STATUS_LABELS: Record<string, string> = {
  active: 'Активна',
  in_development: 'У розробці',
  inactive: 'Неактивна',
};

export interface DriveSyncOptions {
  /** Назва підрозділу за його id (для колонки «Відділ»). */
  departmentLabel?: (departmentId: string) => string;
  /** ПІБ співробітника за його id. */
  employeeLabel?: (employeeId: string) => string;
  /** Назва локації за її id. */
  locationLabel?: (locationId: string) => string;
  /** Назва дії за її id. */
  actionLabel?: (actionId: string) => string;
  /** Підпис елемента довідника за типом і ключем. */
  dictionaryLabel?: (dictType: DictType, key: string) => string;
  /** Підпис виду зайнятості (зміни) за ключем. */
  shiftTypeLabel?: (key: string) => string;
  /** Підпис типу локації за ключем. */
  locationTypeLabel?: (key: string) => string;
}

/** Возвращает адрес скрипта, если подключение настроено. */
function driveUrl(settings: AppSettings): string | null {
  if (settings.projectSheets?.autoSync === false) return null;
  const url = normalizeAppsScriptUrl(settings.appsScriptUrl);
  if (!url || !isAppsScriptUrl(url)) return null;
  return url;
}

function resolveRef(value: unknown, resolver?: (id: string) => string): string {
  const id = String(value ?? '').trim();
  if (!id) return '';
  const label = resolver ? resolver(id) : '';
  return label || id;
}

function labelOf(map: Record<string, string>, value: unknown): string {
  const key = String(value ?? '').trim();
  if (!key) return '';
  return map[key] ?? key;
}

/** id сотрудника для вкладки «Особовий склад»: N001, N002… из табельного номера (code). */
export function employeeSheetId(record: Record<string, unknown>): string {
  const code = String(record.code ?? '').trim();
  const codeDigits = code.match(/\d+/);
  if (codeDigits) return `N${codeDigits[0].padStart(3, '0')}`;
  const recordId = String(record.id ?? '').trim();
  const idDigits = recordId.match(/\d+/);
  if (idDigits) return `N${idDigits[0].padStart(3, '0')}`;
  return code || recordId;
}

/** Строка для вкладки «Особовий склад»: только нужные колонки и их порядок. */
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

/** Строка для вкладки «Майно». */
export function toAssetDriveRow(
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  return {
    id: String(record.id ?? ''),
    'Назва': String(record.assetName ?? ''),
    'Категорія': resolveRef(record.category, (key) => options?.dictionaryLabel?.('assetCategory', key) ?? ''),
    'Серійний номер': String(record.serialNumber ?? ''),
    'Видав': resolveRef(record.issuedById, options?.employeeLabel),
    'Прийняв': resolveRef(record.receivedById ?? record.employeeId, options?.employeeLabel),
    'Локація': resolveRef(record.locationId, options?.locationLabel),
    'Стан': labelOf(ASSET_CONDITION_LABELS, record.condition),
    'Статус': labelOf(ASSET_STATUS_LABELS, record.status),
    'Дата видачі': String(record.assignedAt ?? ''),
    'Дата повернення': String(record.returnedAt ?? ''),
  };
}

/** Строка для вкладки «Відпустки». */
export function toVacationDriveRow(
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  return {
    id: String(record.id ?? ''),
    'Співробітник': resolveRef(record.employeeId, options?.employeeLabel),
    'Тип відпустки':
      options?.dictionaryLabel?.('vacationType', String(record.vacationType ?? '')) ||
      labelOf(VACATION_TYPE_LABELS, record.vacationType),
    'Дата початку': String(record.startDate ?? ''),
    'Дата закінчення': String(record.endDate ?? ''),
    'Кількість днів': record.daysCount ?? '',
    'Статус': labelOf(VACATION_STATUS_LABELS, record.status),
    'Примітки': String(record.note ?? ''),
  };
}

function resolveShiftKind(value: unknown, options?: DriveSyncOptions): string {
  const key = String(value ?? '').trim();
  if (!key) return '';
  const fromAction = options?.actionLabel ? options.actionLabel(key) : '';
  if (fromAction && fromAction !== key) return fromAction;
  const fromShift = options?.shiftTypeLabel ? options.shiftTypeLabel(key) : '';
  if (fromShift && fromShift !== key) return fromShift;
  return key;
}

/** Строка вкладки «Графік робіт»: зміна. */
export function toShiftDriveRow(
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  const planned = Number(record.plannedHours ?? 0);
  const actual = Number(record.actualHours ?? 0);
  return {
    id: String(record.id ?? ''),
    'Тип запису': 'Зміна',
    'Співробітник': resolveRef(record.employeeId, options?.employeeLabel),
    'Дата': String(record.date ?? ''),
    'Вид зайнятості': resolveShiftKind(record.shiftType, options),
    'Вид дії': '',
    'Локація': resolveRef(record.locationId, options?.locationLabel),
    'Початок': '',
    'Кінець': '',
    'Годин': actual > 0 ? actual : planned,
    'Статус': labelOf(SHIFT_STATUS_LABELS, record.status),
    'Примітки': String(record.note ?? ''),
  };
}

/** Строка вкладки «Графік робіт»: денна робота. */
export function toDailyLogDriveRow(
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  return {
    id: String(record.id ?? ''),
    'Тип запису': 'Денна робота',
    'Співробітник': resolveRef(record.employeeId, options?.employeeLabel),
    'Дата': String(record.date ?? ''),
    'Вид зайнятості': '',
    'Вид дії': resolveRef(record.actionId, options?.actionLabel),
    'Локація': resolveRef(record.locationId, options?.locationLabel),
    'Початок': String(record.startTime ?? ''),
    'Кінець': String(record.endTime ?? ''),
    'Годин': record.hours ?? '',
    'Статус': labelOf(DAILY_STATUS_LABELS, record.status),
    'Примітки': String(record.comment ?? ''),
  };
}

/** Строка для вкладки «Локації». */
export function toLocationDriveRow(
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  const allowed = String(record.allowedActionIds ?? '').trim();
  let allowedLabel = '';
  if (allowed === '*') {
    allowedLabel = 'Всі';
  } else if (allowed) {
    allowedLabel = allowed
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => options?.actionLabel?.(id) || id)
      .join(', ');
  }
  return {
    id: String(record.id ?? ''),
    'Код': String(record.code ?? ''),
    'Назва': String(record.name ?? ''),
    'Тип': resolveRef(record.type, options?.locationTypeLabel),
    'Статус': labelOf(LOCATION_STATUS_LABELS, record.status),
    'Адреса': String(record.address ?? ''),
    'Опис': String(record.description ?? ''),
    'Керівник': resolveRef(record.managerId, options?.employeeLabel),
    'Дозволені дії': allowedLabel,
  };
}

/** Готовит строку для вкладки таблицы по типу коллекции. */
export function toDriveRow(
  sheet: SheetName,
  record: Record<string, unknown>,
  options?: DriveSyncOptions
): Record<string, unknown> {
  switch (sheet) {
    case 'Employees':
      return toEmployeeDriveRow(record, options);
    case 'Assets':
      return toAssetDriveRow(record, options);
    case 'Vacations':
      return toVacationDriveRow(record, options);
    case 'Shifts':
      return toShiftDriveRow(record, options);
    case 'DailyLogs':
      return toDailyLogDriveRow(record, options);
    case 'Locations':
      return toLocationDriveRow(record, options);
    default:
      return { ...record };
  }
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
