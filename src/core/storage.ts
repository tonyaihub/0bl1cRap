import { AppSettings, DatabaseState, OutboxOp } from './types';

const DB_KEY = 'staffsystem_local_cache_v1';
const OUTBOX_KEY = 'staffsystem_outbox_v1';
const SETTINGS_KEY = 'staffsystem_settings_v1';
const THEME_KEY = 'staffsystem_theme';
const LOCALE_UK_MIGRATED_KEY = 'staffsystem_locale_uk_migrated_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  syncMode: 'mock',
  folderName: 'StaffSystem_Data',
  folderId: 'local-folder-StaffSystem_Data',
  spreadsheetId: 'local-sheet-StaffSystem_Master',
  driveFileId: '',
  appsScriptUrl: '',
  pollingIntervalSec: 30,
  simulatedLatencyMs: 320,
  simulateOffline: false,
  enabledModules: {
    dashboard: true,
    checkin: true,
    employees: true,
    shifts: true,
    assets: true,
    vacations: true,
    audit: true,
    admin: true,
    settings: true,
  },
  columnMappings: {},
  locale: 'uk',
  theme: 'dark',
  projectSheets: {
    folderName: 'project',
    folderId: '',
    autoSync: true,
    sheetIds: {},
    sheetUrls: {},
    sheetTabTitles: {},
  },
};

export function loadLocalDb(fallback: () => DatabaseState): DatabaseState {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const base = fallback();
      const merged: DatabaseState = { ...base, ...parsed };
      if (!Array.isArray(parsed.Vacations)) {
        merged.Vacations = base.Vacations;
      }
      if (Array.isArray(merged.RolePermissions)) {
        const hasVacPerms = merged.RolePermissions.some((rp) => rp.moduleKey === 'Vacations');
        if (!hasVacPerms) {
          const vacDefaults = base.RolePermissions.filter((rp) => rp.moduleKey === 'Vacations');
          const filteredOld = merged.RolePermissions.filter((rp) => (rp.moduleKey as string) !== 'Documents');
          merged.RolePermissions = [...filteredOld, ...vacDefaults];
        }
      }
      if (Array.isArray(merged.UsersRoles)) {
        merged.UsersRoles = merged.UsersRoles.map((u) => ({
          ...u,
          allowedModules: u.allowedModules.replace(/\bDocuments\b/g, 'Vacations'),
        }));
      }
      if (Array.isArray(merged.Dictionaries)) {
        const hasShiftTypes = merged.Dictionaries.some((d) => d.dictType === 'shiftType');
        if (!hasShiftTypes) {
          const defaultShiftTypes = base.Dictionaries.filter((d) => d.dictType === 'shiftType');
          merged.Dictionaries = [...merged.Dictionaries, ...defaultShiftTypes];
        }
      }
      const replaceDomain = (val?: string) =>
        typeof val === 'string'
          ? val.replace(/@(staffsystem|company)\.local\b/gi, '@sy5.com')
          : val;
      let emailMigrated = false;
      const migrateEmail = (val?: string): string => {
        const next = replaceDomain(val) ?? '';
        if (next !== (val ?? '')) emailMigrated = true;
        return next;
      };
      if (Array.isArray(merged.Employees)) {
        merged.Employees = merged.Employees.map((e) => ({
          ...e,
          email: migrateEmail(e.email),
          updatedBy: migrateEmail(e.updatedBy),
        }));
      }
      if (Array.isArray(merged.UsersRoles)) {
        merged.UsersRoles = merged.UsersRoles.map((u) => ({
          ...u,
          email: migrateEmail(u.email),
          updatedBy: migrateEmail(u.updatedBy),
        }));
      }
      if (Array.isArray(merged.AuditLog)) {
        merged.AuditLog = merged.AuditLog.map((a) => ({
          ...a,
          actorEmail: migrateEmail(a.actorEmail),
        }));
      }
      const migrateUpdatedBy = <T extends { updatedBy: string }>(list: T[] | undefined): T[] | undefined =>
        Array.isArray(list) ? list.map((r) => ({ ...r, updatedBy: migrateEmail(r.updatedBy) })) : list;
      merged.Locations = migrateUpdatedBy(merged.Locations) ?? [];
      merged.Actions = migrateUpdatedBy(merged.Actions) ?? [];
      merged.DailyLogs = migrateUpdatedBy(merged.DailyLogs) ?? [];
      merged.LocationAssignments = migrateUpdatedBy(merged.LocationAssignments) ?? [];
      merged.Shifts = migrateUpdatedBy(merged.Shifts) ?? [];
      merged.Assets = migrateUpdatedBy(merged.Assets) ?? [];
      merged.Vacations = migrateUpdatedBy(merged.Vacations) ?? [];
      merged.Dictionaries = migrateUpdatedBy(merged.Dictionaries) ?? [];
      merged.RolePermissions = migrateUpdatedBy(merged.RolePermissions) ?? [];
      if (emailMigrated) {
        saveLocalDb(merged);
      }
      return merged;
    }
  } catch {
    // ignore storage errors
  }
  const initial = fallback();
  saveLocalDb(initial);
  return initial;
}

export function saveLocalDb(db: DatabaseState): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('[Storage] saveLocalDb error', err);
  }
}

export function loadOutbox(): OutboxOp[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as OutboxOp[]) : [];
  } catch {
    return [];
  }
}

export function saveOutbox(ops: OutboxOp[]): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(ops));
  } catch (err) {
    console.error('[Storage] saveOutbox error', err);
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const savedTheme = localStorage.getItem(THEME_KEY);
    const theme = savedTheme === 'light' ? 'light' : 'dark';
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      let locale = parsed.locale ?? 'uk';
      if (!localStorage.getItem(LOCALE_UK_MIGRATED_KEY)) {
        locale = 'uk';
        localStorage.setItem(LOCALE_UK_MIGRATED_KEY, '1');
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, ...parsed, locale, theme }));
      }
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        enabledModules: { ...DEFAULT_SETTINGS.enabledModules, ...(parsed.enabledModules ?? {}) },
        locale,
        theme,
      };
    }
    localStorage.setItem(LOCALE_UK_MIGRATED_KEY, '1');
    return { ...DEFAULT_SETTINGS, theme };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(THEME_KEY, settings.theme);
  } catch (err) {
    console.error('[Storage] saveSettings error', err);
  }
}

export function applyThemeToDom(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}
