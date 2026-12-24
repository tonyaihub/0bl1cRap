import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppSettings,
  CurrentSession,
  DatabaseState,
  ModuleKey,
  OutboxOp,
  ProjectSheetKey,
  ProjectSheetsConfig,
  SheetName,
  SyncState,
  ToastMessage,
  ToastType,
} from './types';
import { createSeedDatabase } from './seedData';
import { applyThemeToDom, loadSettings, saveSettings } from './storage';
import { SyncEngine } from '../services/googleSync/syncEngine';
import { eventBus } from './eventBus';
import { EffectivePermission, getModulePermission } from './permissions';
import { formatShortName, uid } from './utils';
import type { User } from 'firebase/auth';
import {
  authenticate,
  findCredentialByEmployeeId,
  hasAnyCredential,
  registerFirstAdmin,
  updateOwnCredentials,
} from './auth';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../services/googleSync/googleAuth';
import { GoogleAuthExpiredError } from '../services/googleSync/googleDriveService';
import {
  pushProjectSheet,
  SHEET_TO_PROJECT_KEY,
} from '../services/googleSync/projectSheetsStore';

const FALLBACK_PROJECT_SHEETS: ProjectSheetsConfig = {
  folderName: 'project',
  folderId: '',
  autoSync: true,
  sheetIds: {},
  sheetUrls: {},
  sheetTabTitles: {},
};

interface AppContextValue {
  db: DatabaseState;
  settings: AppSettings;
  syncState: SyncState;
  outbox: OutboxOp[];
  session: CurrentSession;
  toasts: ToastMessage[];
  activeRoute: string;
  setActiveRoute: (route: string) => void;
  isAuthenticated: boolean;
  hasCredentials: boolean;
  profileModalOpen: boolean;
  setProfileModalOpen: (open: boolean) => void;
  employeeModalId: string | null;
  openEmployeeModal: (employeeId: string) => void;
  closeEmployeeModal: () => void;
  login: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  setupFirstAdmin: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => void;
  updateProfileCredentials: (params: {
    currentPassword: string;
    newEmail: string;
    newPassword?: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  updateSettings: (partial: Partial<AppSettings>) => void;
  toggleTheme: () => void;
  toggleModule: (moduleId: string, enabled: boolean) => void;
  can: (moduleKey: ModuleKey) => EffectivePermission;
  upsertRecord: <T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
    sheet: SheetName,
    record: T
  ) => { ok: true; record: T } | { ok: false; error: string };
  batchUpsertRecords: <T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
    sheet: SheetName,
    records: T[]
  ) => { ok: true; count: number } | { ok: false; error: string };
  deleteRecord: (sheet: SheetName, id: string) => { ok: true } | { ok: false; error: string };
  batchDeleteRecords: (sheet: SheetName, ids: string[]) => { ok: true; count: number } | { ok: false; error: string };
  replaceDatabase: (nextDb: DatabaseState) => void;
  googleUser: User | null;
  googleToken: string | null;
  googleAuthChecking: boolean;
  googleAuthLoading: boolean;
  connectGoogleDrive: () => Promise<{ ok: true; user: User; token: string } | { ok: false; error: string }>;
  disconnectGoogleDrive: () => Promise<void>;
  clearGoogleSession: () => void;
  syncNow: () => Promise<void>;
  resolveConflict: (conflictId: string, resolution: 'keep_local' | 'accept_remote') => Promise<void>;
  simulateConflict: () => void;
  simulateRateLimit: () => void;
  resetDemoData: () => void;
  pushToast: (type: ToastType, message: string) => void;
  dismissToast: (id: string) => void;
  getEmployeeName: (id: string) => string;
  getEmployeeFullName: (id: string) => string;
  getLocationName: (id: string) => string;
  getActionName: (id: string) => string;
  getDepartmentLabel: (id: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const engineRef = useRef<SyncEngine | null>(null);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleAuthChecking, setGoogleAuthChecking] = useState<boolean>(true);
  const [googleAuthLoading, setGoogleAuthLoading] = useState<boolean>(false);
  const settingsRef = useRef<AppSettings>(settings);
  const suppressAutoPushRef = useRef<boolean>(false);
  const pendingProjectKeysRef = useRef<Set<ProjectSheetKey>>(new Set());
  const autoPushTimerRef = useRef<number | null>(null);
  const autoPushInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  if (!engineRef.current) {
    engineRef.current = new SyncEngine(settings, createSeedDatabase, ({ folderId, fileId }) => {
      setSettings((prev) => {
        if (prev.folderId === folderId && prev.driveFileId === fileId) return prev;
        const next: AppSettings = { ...prev, folderId, driveFileId: fileId };
        saveSettings(next);
        engineRef.current?.updateSettings(next);
        return next;
      });
    });
  }

  const [dbVersion, setDbVersion] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>(() => engineRef.current!.getSyncState());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activeRoute, setActiveRoute] = useState<string>('dashboard');
  const [sessionEmpId, setSessionEmpId] = useState<string>('emp-01');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [hasCredentials, setHasCredentials] = useState<boolean>(() => hasAnyCredential());
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [employeeModalId, setEmployeeModalId] = useState<string | null>(null);
  const openEmployeeModal = useCallback((id: string) => {
    if (id) setEmployeeModalId(id);
  }, []);
  const closeEmployeeModal = useCallback(() => setEmployeeModalId(null), []);

  useEffect(() => {
    applyThemeToDom(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const engine = engineRef.current!;

    const flushAutoPush = async () => {
      if (autoPushInFlightRef.current) {
        if (pendingProjectKeysRef.current.size > 0 && autoPushTimerRef.current === null) {
          autoPushTimerRef.current = window.setTimeout(() => {
            autoPushTimerRef.current = null;
            void flushAutoPush();
          }, 900);
        }
        return;
      }

      const token = getAccessToken();
      const ps = settingsRef.current.projectSheets ?? FALLBACK_PROJECT_SHEETS;
      if (!token || !ps.autoSync) {
        pendingProjectKeysRef.current.clear();
        return;
      }

      const keys = Array.from(pendingProjectKeysRef.current);
      pendingProjectKeysRef.current.clear();
      if (keys.length === 0) return;

      autoPushInFlightRef.current = true;
      const updatedTabs: Partial<Record<ProjectSheetKey, string>> = {};
      let syncedAny = false;
      try {
        for (const key of keys) {
          if (!ps.sheetIds[key]) continue;
          const res = await pushProjectSheet(token, key, engine.getDatabase(), {
            ...ps,
            sheetTabTitles: { ...ps.sheetTabTitles, ...updatedTabs },
          });
          updatedTabs[key] = res.tabTitle;
          syncedAny = true;
        }
        if (syncedAny) {
          setSettings((prev) => {
            const prevPs = prev.projectSheets ?? FALLBACK_PROJECT_SHEETS;
            const next: AppSettings = {
              ...prev,
              projectSheets: {
                ...prevPs,
                sheetTabTitles: { ...prevPs.sheetTabTitles, ...updatedTabs },
                lastSyncedAt: new Date().toISOString(),
              },
            };
            saveSettings(next);
            engineRef.current?.updateSettings(next);
            return next;
          });
        }
      } catch (err) {
        if (err instanceof GoogleAuthExpiredError) {
          clearAccessToken();
          setGoogleUser(null);
          setGoogleToken(null);
          eventBus.emit('toast:push', {
            id: uid('toast'),
            type: 'warning',
            message: 'Сесія Google завершилася. Увійдіть повторно для автосинхронізації таблиць.',
          });
        }
      } finally {
        autoPushInFlightRef.current = false;
        if (pendingProjectKeysRef.current.size > 0 && autoPushTimerRef.current === null) {
          autoPushTimerRef.current = window.setTimeout(() => {
            autoPushTimerRef.current = null;
            void flushAutoPush();
          }, 900);
        }
      }
    };

    const offData = eventBus.on('data:changed', ({ sheet }) => {
      setDbVersion((v) => v + 1);
      if (suppressAutoPushRef.current) return;
      const projectKey = SHEET_TO_PROJECT_KEY[sheet as SheetName];
      if (!projectKey) return;
      const token = getAccessToken();
      const ps = settingsRef.current.projectSheets ?? FALLBACK_PROJECT_SHEETS;
      if (!token || !ps.autoSync || !ps.sheetIds[projectKey]) return;

      pendingProjectKeysRef.current.add(projectKey);
      if (autoPushTimerRef.current !== null) {
        window.clearTimeout(autoPushTimerRef.current);
      }
      autoPushTimerRef.current = window.setTimeout(() => {
        autoPushTimerRef.current = null;
        void flushAutoPush();
      }, 900);
    });
    const offSync = eventBus.on('sync:state', (st) => setSyncState(st));
    const offToast = eventBus.on('toast:push', (toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 4200);
    });
    const offNav = eventBus.on('navigate', ({ route }) => setActiveRoute(route));

    return () => {
      if (autoPushTimerRef.current !== null) {
        window.clearTimeout(autoPushTimerRef.current);
        autoPushTimerRef.current = null;
      }
      offData();
      offSync();
      offToast();
      offNav();
      engine.dispose();
    };
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
        setGoogleAuthChecking(false);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
        setGoogleAuthChecking(false);
      }
    );
    return unsubscribe;
  }, []);

  // Re-read reference cleanly on each dbVersion tick
  const db = useMemo(() => {
    void dbVersion;
    const raw = engineRef.current!.getDatabase();
    return {
      Employees: [...raw.Employees],
      Shifts: [...raw.Shifts],
      Assets: [...raw.Assets],
      Vacations: [...raw.Vacations],
      Dictionaries: [...raw.Dictionaries],
      AuditLog: [...raw.AuditLog],
      UsersRoles: [...raw.UsersRoles],
      Locations: [...raw.Locations],
      Actions: [...raw.Actions],
      DailyLogs: [...raw.DailyLogs],
      RolePermissions: [...raw.RolePermissions],
      LocationAssignments: [...raw.LocationAssignments],
    };
  }, [dbVersion]);

  const outbox = useMemo(() => {
    void dbVersion;
    void syncState.pendingCount;
    return engineRef.current!.getOutbox();
  }, [dbVersion, syncState.pendingCount]);

  const session: CurrentSession = useMemo(() => {
    const emp = db.Employees.find((e) => e.id === sessionEmpId) ?? db.Employees[0];
    const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === emp?.id);
    const cred = emp ? findCredentialByEmployeeId(emp.id) : undefined;
    const roleKey = ur?.systemRole ?? 'employee';
    const rolePerm = db.RolePermissions.find((rp) => rp.roleKey === roleKey);
    return {
      employeeId: emp?.id ?? 'emp-01',
      email: cred?.email || ur?.email || emp?.email || 'user@staffsystem.local',
      fullName: emp?.fullName ?? 'Користувач',
      roleKey,
      roleName: rolePerm?.roleName ?? roleKey,
      allowedLocationIds: ur?.allowedLocationIds ?? emp?.allowedLocationIds ?? '*',
    };
  }, [db.Employees, db.UsersRoles, db.RolePermissions, sessionEmpId, isAuthenticated]);

  const pushToast = useCallback((type: ToastType, message: string) => {
    eventBus.emit('toast:push', { id: uid('toast'), type, message });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => {
      const theme: 'dark' | 'light' = prev.theme === 'dark' ? 'light' : 'dark';
      const next: AppSettings = { ...prev, theme };
      saveSettings(next);
      applyThemeToDom(theme);
      return next;
    });
  }, []);

  const toggleModule = useCallback((moduleId: string, enabled: boolean) => {
    setSettings((prev) => {
      const next = {
        ...prev,
        enabledModules: { ...prev.enabledModules, [moduleId]: enabled },
      };
      saveSettings(next);
      eventBus.emit('module:toggled', { moduleId, enabled });
      return next;
    });
  }, []);

  const can = useCallback(
    (moduleKey: ModuleKey) => getModulePermission(db.RolePermissions, session.roleKey, moduleKey),
    [db.RolePermissions, session.roleKey]
  );

  const upsertRecord = useCallback(
    <T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
      sheet: SheetName,
      record: T
    ) => {
      const res = engineRef.current!.upsert(sheet, record, session.email);
      if (!res.ok) {
        pushToast('error', `Помилка валідації: ${res.error}`);
      }
      return res;
    },
    [session.email, pushToast]
  );

  const batchUpsertRecords = useCallback(
    <T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
      sheet: SheetName,
      records: T[]
    ) => {
      const res = engineRef.current!.batchUpsert(sheet, records, session.email);
      if (!res.ok) {
        pushToast('error', `Помилка пакетного оновлення: ${res.error}`);
      }
      return res;
    },
    [session.email, pushToast]
  );

  const deleteRecord = useCallback(
    (sheet: SheetName, id: string) => {
      const res = engineRef.current!.deleteRecord(sheet, id, session.email);
      if (!res.ok) {
        pushToast('error', `Помилка видалення: ${res.error}`);
      }
      return res;
    },
    [session.email, pushToast]
  );

  const batchDeleteRecords = useCallback(
    (sheet: SheetName, ids: string[]) => {
      const res = engineRef.current!.batchDelete(sheet, ids, session.email);
      if (!res.ok) {
        pushToast('error', `Помилка пакетного видалення: ${res.error}`);
      }
      return res;
    },
    [session.email, pushToast]
  );

  const replaceDatabase = useCallback((nextDb: DatabaseState) => {
    suppressAutoPushRef.current = true;
    pendingProjectKeysRef.current.clear();
    if (autoPushTimerRef.current !== null) {
      window.clearTimeout(autoPushTimerRef.current);
      autoPushTimerRef.current = null;
    }
    try {
      engineRef.current!.replaceDatabase(nextDb);
    } finally {
      window.setTimeout(() => {
        suppressAutoPushRef.current = false;
      }, 200);
    }
  }, []);

  const connectGoogleDrive = useCallback(async () => {
    setGoogleAuthLoading(true);
    try {
      const { user, accessToken } = await googleSignIn();
      setGoogleUser(user);
      setGoogleToken(accessToken);
      return { ok: true as const, user, token: accessToken };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Не вдалося виконати вхід через Google. Дозвольте спливаючі вікна та спробуйте ще раз.';
      return { ok: false as const, error: message };
    } finally {
      setGoogleAuthLoading(false);
    }
  }, []);

  const clearGoogleSession = useCallback(() => {
    clearAccessToken();
    setGoogleUser(null);
    setGoogleToken(null);
  }, []);

  const disconnectGoogleDrive = useCallback(async () => {
    await googleSignOut();
    setGoogleUser(null);
    setGoogleToken(null);
    setSettings((prev) => {
      if (prev.syncMode !== 'google_drive') return prev;
      const next: AppSettings = { ...prev, syncMode: 'mock' };
      saveSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
    pushToast('info', 'Google Drive відключено');
  }, [pushToast]);

  const syncNow = useCallback(() => engineRef.current!.syncNow(), []);
  const resolveConflict = useCallback(
    (conflictId: string, resolution: 'keep_local' | 'accept_remote') =>
      engineRef.current!.resolveConflict(conflictId, resolution, session.email),
    [session.email]
  );
  const simulateConflict = useCallback(() => engineRef.current!.simulateConflictDemo(), []);
  const simulateRateLimit = useCallback(() => engineRef.current!.simulateRateLimit(), []);
  const resetDemoData = useCallback(() => {
    engineRef.current!.resetAllDemoData();
    pushToast('success', 'Демо-дані повністю відновлено');
  }, [pushToast]);

  const getEmployeeName = useCallback(
    (id: string) => {
      const emp = db.Employees.find((e) => e.id === id);
      return emp ? formatShortName(emp.fullName) : '—';
    },
    [db.Employees]
  );
  const getEmployeeFullName = useCallback(
    (id: string) => db.Employees.find((e) => e.id === id)?.fullName ?? '—',
    [db.Employees]
  );
  const getLocationName = useCallback(
    (id: string) => db.Locations.find((l) => l.id === id)?.name ?? '—',
    [db.Locations]
  );
  const getActionName = useCallback(
    (id: string) => db.Actions.find((a) => a.id === id)?.name ?? '—',
    [db.Actions]
  );
  const getDepartmentLabel = useCallback(
    (id: string) => db.Dictionaries.find((d) => d.id === id)?.label ?? '—',
    [db.Dictionaries]
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await authenticate(email, password);
    if (!res.ok) return res;
    setSessionEmpId(res.cred.employeeId);
    setIsAuthenticated(true);
    setActiveRoute('dashboard');
    return { ok: true as const };
  }, []);

  const setupFirstAdmin = useCallback(async (email: string, password: string) => {
    const adminEmp =
      engineRef.current!.getDatabase().Employees.find((e) => e.id === 'emp-01') ??
      engineRef.current!.getDatabase().Employees[0];
    const empId = adminEmp?.id ?? 'emp-01';
    const res = await registerFirstAdmin(empId, email, password);
    if (!res.ok) return res;

    // Sync chosen admin email into Employees & UsersRoles
    const rawDb = engineRef.current!.getDatabase();
    const emp = rawDb.Employees.find((e) => e.id === empId);
    if (emp && emp.email !== res.cred.email) {
      engineRef.current!.upsert('Employees', { ...emp, email: res.cred.email }, res.cred.email);
    }
    const ur = rawDb.UsersRoles.find((u) => u.employeeId === empId);
    if (ur && ur.email !== res.cred.email) {
      engineRef.current!.upsert('UsersRoles', { ...ur, email: res.cred.email }, res.cred.email);
    }

    setHasCredentials(true);
    setSessionEmpId(empId);
    setIsAuthenticated(true);
    setActiveRoute('dashboard');
    return { ok: true as const };
  }, []);

  const logout = useCallback(() => {
    setIsAuthenticated(false);
    setProfileModalOpen(false);
    setEmployeeModalId(null);
  }, []);

  const updateProfileCredentials = useCallback(
    async (params: { currentPassword: string; newEmail: string; newPassword?: string }) => {
      const res = await updateOwnCredentials({
        employeeId: session.employeeId,
        currentPassword: params.currentPassword,
        newEmail: params.newEmail,
        newPassword: params.newPassword,
      });
      if (!res.ok) return res;

      const rawDb = engineRef.current!.getDatabase();
      const emp = rawDb.Employees.find((e) => e.id === session.employeeId);
      if (emp && emp.email !== res.cred.email) {
        engineRef.current!.upsert('Employees', { ...emp, email: res.cred.email }, res.cred.email);
      }
      const ur = rawDb.UsersRoles.find((u) => u.employeeId === session.employeeId);
      if (ur && ur.email !== res.cred.email) {
        engineRef.current!.upsert('UsersRoles', { ...ur, email: res.cred.email }, res.cred.email);
      }
      setDbVersion((v) => v + 1);
      return { ok: true as const };
    },
    [session.employeeId]
  );

  const value: AppContextValue = {
    db,
    settings,
    syncState,
    outbox,
    session,
    toasts,
    activeRoute,
    setActiveRoute,
    isAuthenticated,
    hasCredentials,
    profileModalOpen,
    setProfileModalOpen,
    employeeModalId,
    openEmployeeModal,
    closeEmployeeModal,
    login,
    setupFirstAdmin,
    logout,
    updateProfileCredentials,
    updateSettings,
    toggleTheme,
    toggleModule,
    can,
    upsertRecord,
    batchUpsertRecords,
    deleteRecord,
    batchDeleteRecords,
    replaceDatabase,
    googleUser,
    googleToken,
    googleAuthChecking,
    googleAuthLoading,
    connectGoogleDrive,
    disconnectGoogleDrive,
    clearGoogleSession,
    syncNow,
    resolveConflict,
    simulateConflict,
    simulateRateLimit,
    resetDemoData,
    pushToast,
    dismissToast,
    getEmployeeName,
    getEmployeeFullName,
    getLocationName,
    getActionName,
    getDepartmentLabel,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
