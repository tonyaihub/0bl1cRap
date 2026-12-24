import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppSettings,
  CurrentSession,
  DatabaseState,
  ModuleKey,
  OutboxOp,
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
import {
  authenticate,
  findCredentialByEmployeeId,
  hasAnyCredential,
  registerFirstAdmin,
  updateOwnCredentials,
} from './auth';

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

  if (!engineRef.current) {
    engineRef.current = new SyncEngine(settings, createSeedDatabase);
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
    const offData = eventBus.on('data:changed', () => setDbVersion((v) => v + 1));
    const offSync = eventBus.on('sync:state', (st) => setSyncState(st));
    const offToast = eventBus.on('toast:push', (toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 4200);
    });
    const offNav = eventBus.on('navigate', ({ route }) => setActiveRoute(route));

    return () => {
      offData();
      offSync();
      offToast();
      offNav();
      engine.dispose();
    };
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
