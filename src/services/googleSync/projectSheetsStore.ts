import {
  Asset,
  AssetCondition,
  AssetStatus,
  DatabaseState,
  Employee,
  EmployeeStatus,
  LocationItem,
  LocationStatus,
  LocationType,
  ProjectSheetKey,
  ProjectSheetsConfig,
  SheetName,
  Shift,
  ShiftStatus,
  UserRole,
  Vacation,
  VacationStatus,
  VacationType,
} from '../../core/types';
import { nowIso, todayIso, uid } from '../../core/utils';
import {
  DriveFileMeta,
  findExistingFolderByName,
  listSpreadsheetsInFolder,
} from './googleDriveService';
import { getSpreadsheetMeta, readSheetRows, writeSheetRows } from './googleSheetsService';

export interface ProjectTableMeta {
  key: ProjectSheetKey;
  title: string;
  description: string;
  sourceSheets: SheetName[];
}

export const PROJECT_TABLES: ProjectTableMeta[] = [
  {
    key: 'users',
    title: 'users',
    description: 'Усі дані про користувачів та співробітників',
    sourceSheets: ['Employees', 'UsersRoles'],
  },
  {
    key: 'maino',
    title: 'maino',
    description: 'Дані про видачу, повернення та рух майна',
    sourceSheets: ['Assets'],
  },
  {
    key: 'vacation',
    title: 'vacation',
    description: 'Минулі, поточні та заплановані відпустки',
    sourceSheets: ['Vacations'],
  },
  {
    key: 'work',
    title: 'work',
    description: 'Графік чергувань і зайнятості на локаціях',
    sourceSheets: ['Shifts'],
  },
  {
    key: 'loc',
    title: 'loc',
    description: 'Дані про локації та дозволені види робіт',
    sourceSheets: ['Locations'],
  },
];

export const SHEET_TO_PROJECT_KEY: Partial<Record<SheetName, ProjectSheetKey>> = {
  Employees: 'users',
  UsersRoles: 'users',
  Assets: 'maino',
  Vacations: 'vacation',
  Shifts: 'work',
  Locations: 'loc',
};

function parseBool(val: string | undefined, fallback = false): boolean {
  if (val === undefined || val === '') return fallback;
  const s = val.trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes' || s === 'так') return true;
  if (s === 'false' || s === '0' || s === 'no' || s === 'ні') return false;
  return fallback;
}

function parseNum(val: string | undefined, fallback = 0): number {
  if (val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function rowsToObjects(rows: string[][]): Array<Record<string, string>> {
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const result: Array<Record<string, string>> = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((cell) => !cell || !cell.trim())) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      obj[headers[c]] = r[c] ?? '';
    }
    result.push(obj);
  }
  return result;
}

function getEmployeeLabel(db: DatabaseState, employeeId: string): string {
  return db.Employees.find((e) => e.id === employeeId)?.fullName ?? '';
}

function getLocationLabel(db: DatabaseState, locationId: string): string {
  return db.Locations.find((l) => l.id === locationId)?.name ?? '';
}

function getActionLabel(db: DatabaseState, actionId: string): string {
  return db.Actions.find((a) => a.id === actionId)?.name ?? actionId;
}

export async function discoverProjectSheets(
  token: string,
  folderName: string
): Promise<{
  folder: DriveFileMeta | null;
  matched: Partial<Record<ProjectSheetKey, DriveFileMeta>>;
  allSpreadsheets: DriveFileMeta[];
  configPatch: Partial<ProjectSheetsConfig>;
}> {
  const folder = await findExistingFolderByName(token, folderName);
  if (!folder) {
    return {
      folder: null,
      matched: {},
      allSpreadsheets: [],
      configPatch: { folderName: folderName.trim(), folderId: '', sheetIds: {}, sheetUrls: {}, sheetTabTitles: {} },
    };
  }

  const allSpreadsheets = await listSpreadsheetsInFolder(token, folder.id);
  const matched: Partial<Record<ProjectSheetKey, DriveFileMeta>> = {};
  const sheetIds: Partial<Record<ProjectSheetKey, string>> = {};
  const sheetUrls: Partial<Record<ProjectSheetKey, string>> = {};
  const sheetTabTitles: Partial<Record<ProjectSheetKey, string>> = {};

  for (const meta of PROJECT_TABLES) {
    const file = allSpreadsheets.find((f) => {
      const normalized = f.name.trim().toLowerCase().replace(/\.xlsx?$/i, '');
      return normalized === meta.key;
    });
    if (file) {
      matched[meta.key] = file;
      sheetIds[meta.key] = file.id;
      if (file.webViewLink) sheetUrls[meta.key] = file.webViewLink;
      try {
        const info = await getSpreadsheetMeta(token, file.id);
        sheetTabTitles[meta.key] = info.firstSheetTitle;
      } catch {
        // leave tab title empty; push/pull will re-fetch
      }
    }
  }

  return {
    folder,
    matched,
    allSpreadsheets,
    configPatch: {
      folderName: folder.name,
      folderId: folder.id,
      sheetIds,
      sheetUrls,
      sheetTabTitles,
    },
  };
}

function serializeTable(key: ProjectSheetKey, db: DatabaseState): Array<Array<string | number | boolean>> {
  switch (key) {
    case 'users': {
      const headers = [
        'id',
        'code',
        'fullName',
        'rank',
        'callsign',
        'birthDate',
        'email',
        'phone',
        'departmentId',
        'roleTitle',
        'systemRole',
        'managerId',
        'status',
        'hireDate',
        'tags',
        'notes',
        'allowedLocationIds',
        'version',
        'updatedAt',
        'updatedBy',
        'isArchived',
      ];
      const rows = db.Employees.map((e) => {
        const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === e.id);
        return [
          e.id,
          e.code,
          e.fullName,
          e.rank ?? '',
          e.callsign ?? '',
          e.birthDate ?? '',
          e.email,
          e.phone,
          e.departmentId,
          e.roleTitle,
          ur?.systemRole ?? 'employee',
          e.managerId,
          e.status,
          e.hireDate,
          e.tags,
          e.notes,
          e.allowedLocationIds,
          e.version,
          e.updatedAt,
          e.updatedBy,
          e.isArchived,
        ];
      });
      return [headers, ...rows];
    }

    case 'maino': {
      const headers = [
        'id',
        'employeeId',
        'employeeName',
        'assetName',
        'category',
        'serialNumber',
        'assignedAt',
        'returnedAt',
        'condition',
        'status',
        'version',
        'updatedAt',
        'updatedBy',
        'isArchived',
      ];
      const rows = db.Assets.map((a) => [
        a.id,
        a.employeeId,
        getEmployeeLabel(db, a.employeeId),
        a.assetName,
        a.category,
        a.serialNumber,
        a.assignedAt,
        a.returnedAt,
        a.condition,
        a.status,
        a.version,
        a.updatedAt,
        a.updatedBy,
        a.isArchived,
      ]);
      return [headers, ...rows];
    }

    case 'vacation': {
      const headers = [
        'id',
        'employeeId',
        'employeeName',
        'vacationType',
        'startDate',
        'endDate',
        'daysCount',
        'status',
        'note',
        'version',
        'updatedAt',
        'updatedBy',
        'isArchived',
      ];
      const rows = db.Vacations.map((v) => [
        v.id,
        v.employeeId,
        getEmployeeLabel(db, v.employeeId),
        v.vacationType,
        v.startDate,
        v.endDate,
        v.daysCount,
        v.status,
        v.note,
        v.version,
        v.updatedAt,
        v.updatedBy,
        v.isArchived,
      ]);
      return [headers, ...rows];
    }

    case 'work': {
      const headers = [
        'id',
        'employeeId',
        'employeeName',
        'date',
        'shiftType',
        'actionName',
        'locationId',
        'locationName',
        'plannedHours',
        'actualHours',
        'status',
        'note',
        'version',
        'updatedAt',
        'updatedBy',
        'isArchived',
      ];
      const rows = db.Shifts.map((s) => [
        s.id,
        s.employeeId,
        getEmployeeLabel(db, s.employeeId),
        s.date,
        s.shiftType,
        getActionLabel(db, s.shiftType),
        s.locationId ?? '',
        s.locationId ? getLocationLabel(db, s.locationId) : '',
        s.plannedHours,
        s.actualHours,
        s.status,
        s.note,
        s.version,
        s.updatedAt,
        s.updatedBy,
        s.isArchived,
      ]);
      return [headers, ...rows];
    }

    case 'loc': {
      const headers = [
        'id',
        'code',
        'name',
        'type',
        'status',
        'address',
        'description',
        'managerId',
        'managerName',
        'allowedActionIds',
        'version',
        'updatedAt',
        'updatedBy',
        'isArchived',
      ];
      const rows = db.Locations.map((l) => [
        l.id,
        l.code,
        l.name,
        l.type,
        l.status,
        l.address,
        l.description,
        l.managerId,
        getEmployeeLabel(db, l.managerId),
        l.allowedActionIds,
        l.version,
        l.updatedAt,
        l.updatedBy,
        l.isArchived,
      ]);
      return [headers, ...rows];
    }
  }
}

function applyPulledRows(key: ProjectSheetKey, rows: string[][], currentDb: DatabaseState): DatabaseState {
  const objects = rowsToObjects(rows);
  if (rows.length === 0) {
    return currentDb;
  }

  switch (key) {
    case 'users': {
      const employees: Employee[] = objects
        .filter((o) => o.fullName || o.id)
        .map((o) => ({
          id: o.id || uid('emp'),
          code: o.code || '',
          fullName: o.fullName || o['ПІБ'] || o['ФИО'] || '',
          rank: o.rank || o['Звання'] || o['звание'] || o['Звание'] || '',
          callsign: o.callsign || o['Позивний'] || o['Позывной'] || o['Позывные'] || '',
          birthDate: o.birthDate || o['День народження'] || o['Дата народження'] || o['Дата рождения'] || '',
          email: o.email || '',
          phone: o.phone || '',
          departmentId: o.departmentId || '',
          roleTitle: o.roleTitle || 'Співробітник',
          managerId: o.managerId || '',
          status: (['active', 'vacation', 'sick', 'business_trip', 'inactive', 'dismissed'].includes(o.status)
            ? o.status
            : 'active') as EmployeeStatus,
          hireDate: o.hireDate || todayIso(),
          tags: o.tags || '',
          notes: o.notes || '',
          allowedLocationIds: o.allowedLocationIds || '*',
          version: Math.max(1, parseNum(o.version, 1)),
          updatedAt: o.updatedAt || nowIso(),
          updatedBy: o.updatedBy || 'google-sheets',
          isArchived: parseBool(o.isArchived, false),
        }));

      const usersRoles: UserRole[] = [...currentDb.UsersRoles];
      for (const o of objects) {
        if (!o.id || !o.systemRole) continue;
        const idx = usersRoles.findIndex((u) => u.employeeId === o.id);
        if (idx >= 0) {
          usersRoles[idx] = {
            ...usersRoles[idx],
            email: o.email || usersRoles[idx].email,
            systemRole: o.systemRole,
          };
        } else {
          usersRoles.push({
            id: uid('ur'),
            employeeId: o.id,
            email: o.email || `${o.id}@staffsystem.local`,
            systemRole: o.systemRole,
            allowedModules: '*',
            allowedLocationIds: o.allowedLocationIds || '*',
            isActive: true,
            version: 1,
            updatedAt: nowIso(),
            updatedBy: 'google-sheets',
            isArchived: false,
          });
        }
      }

      return { ...currentDb, Employees: employees, UsersRoles: usersRoles };
    }

    case 'maino': {
      const assets: Asset[] = objects
        .filter((o) => o.assetName || o.id)
        .map((o) => ({
          id: o.id || uid('ast'),
          employeeId: o.employeeId || '',
          assetName: o.assetName || '',
          category: o.category || '',
          serialNumber: o.serialNumber || '',
          assignedAt: o.assignedAt || todayIso(),
          returnedAt: o.returnedAt || '',
          condition: (['new', 'good', 'fair', 'damaged'].includes(o.condition)
            ? o.condition
            : 'good') as AssetCondition,
          status: (['assigned', 'returned', 'maintenance', 'lost'].includes(o.status)
            ? o.status
            : 'assigned') as AssetStatus,
          version: Math.max(1, parseNum(o.version, 1)),
          updatedAt: o.updatedAt || nowIso(),
          updatedBy: o.updatedBy || 'google-sheets',
          isArchived: parseBool(o.isArchived, false),
        }));
      return { ...currentDb, Assets: assets };
    }

    case 'vacation': {
      const vacations: Vacation[] = objects
        .filter((o) => o.employeeId || o.id)
        .map((o) => ({
          id: o.id || uid('vac'),
          employeeId: o.employeeId || '',
          vacationType: (['annual', 'unpaid', 'study', 'additional', 'other'].includes(o.vacationType)
            ? o.vacationType
            : 'annual') as VacationType,
          startDate: o.startDate || todayIso(),
          endDate: o.endDate || o.startDate || todayIso(),
          daysCount: Math.max(1, parseNum(o.daysCount, 1)),
          status: (['planned', 'approved', 'active', 'completed', 'cancelled'].includes(o.status)
            ? o.status
            : 'planned') as VacationStatus,
          note: o.note || '',
          version: Math.max(1, parseNum(o.version, 1)),
          updatedAt: o.updatedAt || nowIso(),
          updatedBy: o.updatedBy || 'google-sheets',
          isArchived: parseBool(o.isArchived, false),
        }));
      return { ...currentDb, Vacations: vacations };
    }

    case 'work': {
      const shifts: Shift[] = objects
        .filter((o) => o.employeeId || o.date || o.id)
        .map((o) => ({
          id: o.id || uid('sh'),
          employeeId: o.employeeId || '',
          date: o.date || todayIso(),
          shiftType: o.shiftType || 'day',
          plannedHours: parseNum(o.plannedHours, 8),
          actualHours: parseNum(o.actualHours, 0),
          status: (['planned', 'confirmed', 'completed', 'cancelled'].includes(o.status)
            ? o.status
            : 'planned') as ShiftStatus,
          locationId: o.locationId || '',
          note: o.note || '',
          version: Math.max(1, parseNum(o.version, 1)),
          updatedAt: o.updatedAt || nowIso(),
          updatedBy: o.updatedBy || 'google-sheets',
          isArchived: parseBool(o.isArchived, false),
        }));
      return { ...currentDb, Shifts: shifts };
    }

    case 'loc': {
      const locations: LocationItem[] = objects
        .filter((o) => o.name || o.id)
        .map((o) => ({
          id: o.id || uid('loc'),
          code: o.code || '',
          name: o.name || '',
          type: (['workshop', 'warehouse', 'office', 'field', 'remote'].includes(o.type)
            ? o.type
            : 'workshop') as LocationType,
          status: (['active', 'in_development', 'inactive'].includes(o.status)
            ? o.status
            : 'active') as LocationStatus,
          address: o.address || '',
          description: o.description || '',
          managerId: o.managerId || '',
          allowedActionIds: o.allowedActionIds || '*',
          version: Math.max(1, parseNum(o.version, 1)),
          updatedAt: o.updatedAt || nowIso(),
          updatedBy: o.updatedBy || 'google-sheets',
          isArchived: parseBool(o.isArchived, false),
        }));
      return { ...currentDb, Locations: locations };
    }
  }
}

async function resolveTabTitle(
  token: string,
  spreadsheetId: string,
  cachedTitle?: string
): Promise<string> {
  if (cachedTitle) return cachedTitle;
  const meta = await getSpreadsheetMeta(token, spreadsheetId);
  return meta.firstSheetTitle;
}

export async function pushProjectSheet(
  token: string,
  key: ProjectSheetKey,
  db: DatabaseState,
  config: ProjectSheetsConfig
): Promise<{ tabTitle: string; rowCount: number }> {
  const spreadsheetId = config.sheetIds[key];
  if (!spreadsheetId) {
    throw new Error(`Таблицю «${key}» не знайдено у папці «${config.folderName}»`);
  }
  const tabTitle = await resolveTabTitle(token, spreadsheetId, config.sheetTabTitles[key]);
  const rows = serializeTable(key, db);
  await writeSheetRows(token, spreadsheetId, tabTitle, rows);
  return { tabTitle, rowCount: Math.max(0, rows.length - 1) };
}

export async function pushAllProjectSheets(
  token: string,
  db: DatabaseState,
  config: ProjectSheetsConfig
): Promise<{ updated: ProjectSheetKey[]; missing: ProjectSheetKey[]; tabTitles: Partial<Record<ProjectSheetKey, string>> }> {
  const updated: ProjectSheetKey[] = [];
  const missing: ProjectSheetKey[] = [];
  const tabTitles: Partial<Record<ProjectSheetKey, string>> = { ...config.sheetTabTitles };

  for (const meta of PROJECT_TABLES) {
    const spreadsheetId = config.sheetIds[meta.key];
    if (!spreadsheetId) {
      missing.push(meta.key);
      continue;
    }
    const { tabTitle } = await pushProjectSheet(token, meta.key, db, { ...config, sheetTabTitles: tabTitles });
    tabTitles[meta.key] = tabTitle;
    updated.push(meta.key);
  }

  return { updated, missing, tabTitles };
}

export async function pullProjectSheet(
  token: string,
  key: ProjectSheetKey,
  currentDb: DatabaseState,
  config: ProjectSheetsConfig
): Promise<{ nextDb: DatabaseState; tabTitle: string; rowCount: number }> {
  const spreadsheetId = config.sheetIds[key];
  if (!spreadsheetId) {
    throw new Error(`Таблицю «${key}» не знайдено у папці «${config.folderName}»`);
  }
  const tabTitle = await resolveTabTitle(token, spreadsheetId, config.sheetTabTitles[key]);
  const rows = await readSheetRows(token, spreadsheetId, tabTitle);
  const nextDb = applyPulledRows(key, rows, currentDb);
  return { nextDb, tabTitle, rowCount: Math.max(0, rows.length - 1) };
}

export async function pullAllProjectSheets(
  token: string,
  currentDb: DatabaseState,
  config: ProjectSheetsConfig
): Promise<{ nextDb: DatabaseState; pulled: ProjectSheetKey[]; missing: ProjectSheetKey[]; tabTitles: Partial<Record<ProjectSheetKey, string>> }> {
  let nextDb = currentDb;
  const pulled: ProjectSheetKey[] = [];
  const missing: ProjectSheetKey[] = [];
  const tabTitles: Partial<Record<ProjectSheetKey, string>> = { ...config.sheetTabTitles };

  for (const meta of PROJECT_TABLES) {
    const spreadsheetId = config.sheetIds[meta.key];
    if (!spreadsheetId) {
      missing.push(meta.key);
      continue;
    }
    const res = await pullProjectSheet(token, meta.key, nextDb, { ...config, sheetTabTitles: tabTitles });
    nextDb = res.nextDb;
    tabTitles[meta.key] = res.tabTitle;
    pulled.push(meta.key);
  }

  return { nextDb, pulled, missing, tabTitles };
}

export interface OrehParsedUser {
  rank: string;
  fullName: string;
  callsign: string;
}

export interface OrehImportPreview {
  spreadsheet: DriveFileMeta;
  tabTitle: string;
  users: OrehParsedUser[];
  keptAdminsCount: number;
  removedCount: number;
  detectedHeaders: string[];
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е').replace(/[`'’]/g, '');
}

function isLikelyHeaderRow(row: string[]): boolean {
  const joined = row.map(normalizeHeader).join(' ');
  return (
    joined.includes('зван') ||
    joined.includes('rank') ||
    joined.includes('піб') ||
    joined.includes('фио') ||
    joined.includes('прізв') ||
    joined.includes('фамил') ||
    joined.includes('позив') ||
    joined.includes('позыв') ||
    joined.includes('callsign') ||
    joined.includes('fullname') ||
    joined.includes('full name')
  );
}

export function parseOrehRows(rows: string[][]): { users: OrehParsedUser[]; detectedHeaders: string[] } {
  const nonEmpty = rows.filter((r) => r.some((cell) => cell && cell.trim().length > 0));
  if (nonEmpty.length === 0) {
    return { users: [], detectedHeaders: [] };
  }

  const hasHeader = isLikelyHeaderRow(nonEmpty[0]);
  const detectedHeaders = hasHeader ? nonEmpty[0].map((c) => c.trim()) : [];
  const dataRows = hasHeader ? nonEmpty.slice(1) : nonEmpty;

  let rankIdx = -1;
  let fullNameIdx = -1;
  let lastNameIdx = -1;
  let firstNameIdx = -1;
  let middleNameIdx = -1;
  const callsignIdxs: number[] = [];

  if (hasHeader) {
    const normHeaders = nonEmpty[0].map(normalizeHeader);
    normHeaders.forEach((h, i) => {
      if (!h) return;
      if (rankIdx === -1 && (h.includes('зван') || h.includes('rank') || h.includes('військ') || h.includes('воен'))) {
        rankIdx = i;
      } else if (h.includes('позив') || h.includes('позыв') || h.includes('callsign')) {
        callsignIdxs.push(i);
      } else if (
        fullNameIdx === -1 &&
        (h.includes('піб') || h.includes('фио') || h.includes('fullname') || h.includes('full name') || (h.includes('фамил') && h.includes('имя')) || (h.includes('прізв') && h.includes('ім')))
      ) {
        fullNameIdx = i;
      } else if (lastNameIdx === -1 && (h.includes('прізв') || h.includes('фамил') || h === 'surname' || h === 'lastname')) {
        lastNameIdx = i;
      } else if (firstNameIdx === -1 && (h === 'імя' || h === 'имя' || h.includes('імя') || h.includes('имя') || h === 'firstname' || h === 'name')) {
        firstNameIdx = i;
      } else if (middleNameIdx === -1 && (h.includes('батьков') || h.includes('отчеств') || h.includes('patronymic') || h.includes('middlename'))) {
        middleNameIdx = i;
      }
    });
  } else {
    // Fallback when spreadsheet has no header row:
    // If column 0 looks like a sequence number (1, 2, 3...), shift by 1.
    const sample = dataRows.slice(0, 5);
    const col0Numeric =
      sample.length > 0 && sample.every((r) => /^\d+\.?$/.test((r[0] ?? '').trim()));
    const offset = col0Numeric ? 1 : 0;
    rankIdx = offset;
    fullNameIdx = offset + 1;
    callsignIdxs.push(offset + 2);
  }

  const users: OrehParsedUser[] = [];
  for (const r of dataRows) {
    const rank = rankIdx >= 0 ? (r[rankIdx] ?? '').trim() : '';

    let fullName = '';
    if (fullNameIdx >= 0) {
      fullName = (r[fullNameIdx] ?? '').trim();
    } else if (lastNameIdx >= 0 || firstNameIdx >= 0 || middleNameIdx >= 0) {
      fullName = [
        lastNameIdx >= 0 ? (r[lastNameIdx] ?? '').trim() : '',
        firstNameIdx >= 0 ? (r[firstNameIdx] ?? '').trim() : '',
        middleNameIdx >= 0 ? (r[middleNameIdx] ?? '').trim() : '',
      ]
        .filter(Boolean)
        .join(' ');
    }

    const callsign = callsignIdxs
      .map((i) => (r[i] ?? '').trim())
      .filter(Boolean)
      .join(', ');

    if (!fullName && !callsign) continue;
    // Skip accidental repeated header rows
    if (
      normalizeHeader(fullName).includes('піб') ||
      normalizeHeader(fullName).includes('фио') ||
      normalizeHeader(rank) === 'звання' ||
      normalizeHeader(rank) === 'звание'
    ) {
      continue;
    }

    users.push({
      rank,
      fullName: fullName || callsign,
      callsign,
    });
  }

  return { users, detectedHeaders };
}

function getKeptAdminEmployeeIds(db: DatabaseState, currentEmployeeId: string): Set<string> {
  const adminIds = new Set<string>();
  for (const ur of db.UsersRoles) {
    if (!ur.isArchived && ur.systemRole === 'admin') {
      adminIds.add(ur.employeeId);
    }
  }
  if (currentEmployeeId) {
    adminIds.add(currentEmployeeId);
  }
  return adminIds;
}

export async function previewOrehImport(
  token: string,
  folderName: string,
  currentDb: DatabaseState,
  currentEmployeeId: string
): Promise<OrehImportPreview> {
  const folder = await findExistingFolderByName(token, folderName);
  if (!folder) {
    throw new Error(`Папку «${folderName}» не знайдено на Google Drive`);
  }
  const spreadsheets = await listSpreadsheetsInFolder(token, folder.id);
  const orehFile = spreadsheets.find(
    (f) => f.name.trim().toLowerCase().replace(/\.xlsx?$/i, '') === 'oreh'
  );
  if (!orehFile) {
    throw new Error(`Таблицю «oreh» не знайдено у папці «${folder.name}»`);
  }

  const meta = await getSpreadsheetMeta(token, orehFile.id);
  const rows = await readSheetRows(token, orehFile.id, meta.firstSheetTitle);
  const { users, detectedHeaders } = parseOrehRows(rows);

  if (users.length === 0) {
    throw new Error('У таблиці «oreh» не знайдено жодного запису користувача');
  }

  const adminIds = getKeptAdminEmployeeIds(currentDb, currentEmployeeId);
  const keptAdmins = currentDb.Employees.filter((e) => !e.isArchived && adminIds.has(e.id));
  const removed = currentDb.Employees.filter((e) => !e.isArchived && !adminIds.has(e.id));

  return {
    spreadsheet: orehFile,
    tabTitle: meta.firstSheetTitle,
    users,
    keptAdminsCount: keptAdmins.length,
    removedCount: removed.length,
    detectedHeaders,
  };
}

export function applyOrehImport(
  currentDb: DatabaseState,
  importedUsers: OrehParsedUser[],
  currentEmployeeId: string,
  actorEmail: string
): { nextDb: DatabaseState; addedCount: number; keptAdminsCount: number; removedCount: number } {
  const adminIds = getKeptAdminEmployeeIds(currentDb, currentEmployeeId);
  const keptEmployees = currentDb.Employees.filter((e) => adminIds.has(e.id));
  const keptUserRoles = currentDb.UsersRoles.filter((u) => adminIds.has(u.employeeId));
  const removedCount = currentDb.Employees.filter((e) => !e.isArchived && !adminIds.has(e.id)).length;

  const existingAdminNames = new Set(
    keptEmployees.map((e) => e.fullName.trim().toLowerCase())
  );

  const now = nowIso();
  const today = todayIso();
  const newEmployees: Employee[] = [];
  const newUserRoles: UserRole[] = [];
  let seq = 1;

  for (const row of importedUsers) {
    if (existingAdminNames.has(row.fullName.trim().toLowerCase())) {
      continue;
    }
    const empId = uid('emp');
    newEmployees.push({
      id: empId,
      code: `OR-${String(seq++).padStart(3, '0')}`,
      fullName: row.fullName,
      rank: row.rank,
      callsign: row.callsign,
      email: '',
      phone: '',
      departmentId: '',
      roleTitle: 'Співробітник',
      managerId: currentEmployeeId || keptEmployees[0]?.id || '',
      status: 'active',
      hireDate: today,
      tags: '',
      notes: '',
      allowedLocationIds: '*',
      version: 1,
      updatedAt: now,
      updatedBy: actorEmail || 'oreh-import',
      isArchived: false,
    });
    newUserRoles.push({
      id: uid('ur'),
      employeeId: empId,
      email: `${empId}@staffsystem.local`,
      systemRole: 'employee',
      allowedModules: '*',
      allowedLocationIds: '*',
      isActive: true,
      version: 1,
      updatedAt: now,
      updatedBy: actorEmail || 'oreh-import',
      isArchived: false,
    });
  }

  return {
    nextDb: {
      ...currentDb,
      Employees: [...keptEmployees, ...newEmployees],
      UsersRoles: [...keptUserRoles, ...newUserRoles],
    },
    addedCount: newEmployees.length,
    keptAdminsCount: keptEmployees.filter((e) => !e.isArchived).length,
    removedCount,
  };
}
