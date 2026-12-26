import { AppSettings, DatabaseState } from './types';

const LEGACY_DB_KEY = 'staffsystem_local_cache_v1';
const SETTINGS_KEY = 'staffsystem_settings_v1';
const THEME_KEY = 'staffsystem_theme';
const LOCALE_UK_MIGRATED_KEY = 'staffsystem_locale_uk_migrated_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  syncMode: 'mock',
  folderName: '',
  folderId: '',
  spreadsheetId: '',
  driveFileId: '',
  appsScriptUrl: '',
  pollingIntervalSec: 30,
  simulatedLatencyMs: 0,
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
};

export function hasLegacyLocalCache(): boolean {
  try {
    const raw = localStorage.getItem(LEGACY_DB_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const count =
      (Array.isArray(parsed.Employees) ? parsed.Employees.length : 0) +
      (Array.isArray(parsed.Locations) ? parsed.Locations.length : 0) +
      (Array.isArray(parsed.Shifts) ? parsed.Shifts.length : 0) +
      (Array.isArray(parsed.Assets) ? parsed.Assets.length : 0);
    return count > 0;
  } catch {
    return false;
  }
}

export function readLegacyLocalCache(): DatabaseState | null {
  try {
    const raw = localStorage.getItem(LEGACY_DB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const replaceDomain = (val?: string) =>
      typeof val === 'string'
        ? val.replace(/@(staffsystem|company)\.local\b/gi, '@sy5.com')
        : val;
    const cleanEmail = (val?: string) => replaceDomain(val) ?? '';
    const cleanUpdatedBy = <T extends { updatedBy: string }>(arr: T[] | undefined): T[] =>
      Array.isArray(arr) ? arr.map((r) => ({ ...r, updatedBy: cleanEmail(r.updatedBy) })) : [];

    return {
      Employees: Array.isArray(parsed.Employees)
        ? parsed.Employees.map((e) => ({
            ...e,
            email: cleanEmail(e.email),
            updatedBy: cleanEmail(e.updatedBy),
          }))
        : [],
      UsersRoles: Array.isArray(parsed.UsersRoles)
        ? parsed.UsersRoles.map((u) => ({
            ...u,
            email: cleanEmail(u.email),
            updatedBy: cleanEmail(u.updatedBy),
            allowedModules: String(u.allowedModules ?? '*').replace(/\bDocuments\b/g, 'Vacations'),
          }))
        : [],
      Shifts: cleanUpdatedBy(parsed.Shifts),
      Assets: cleanUpdatedBy(parsed.Assets),
      Vacations: cleanUpdatedBy(parsed.Vacations),
      Locations: cleanUpdatedBy(parsed.Locations),
      LocationAssignments: cleanUpdatedBy(parsed.LocationAssignments),
      Actions: cleanUpdatedBy(parsed.Actions),
      DailyLogs: cleanUpdatedBy(parsed.DailyLogs),
      Dictionaries: cleanUpdatedBy(parsed.Dictionaries),
      RolePermissions: cleanUpdatedBy(parsed.RolePermissions),
      AuditLog: Array.isArray(parsed.AuditLog)
        ? parsed.AuditLog.map((a) => ({ ...a, actorEmail: cleanEmail(a.actorEmail) }))
        : [],
    };
  } catch {
    return null;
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
