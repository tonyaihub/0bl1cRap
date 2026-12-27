import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AppSettings,
  AuditLogEntry,
  CurrentSession,
  DatabaseState,
  ModuleKey,
  SheetName,
  ToastMessage,
  ToastType,
} from './types';
import { createSeedDatabase } from './seedData';
import {
  applyThemeToDom,
  hasLegacyLocalCache,
  loadSettings,
  readLegacyLocalCache,
  saveSettings,
} from './storage';
import { validateRecord } from './schemas';
import { getShiftDefinitions } from './shiftTypes';
import { getLocationTypeLabel } from './locationTypes';
import { eventBus } from './eventBus';
import { EffectivePermission, getModulePermission } from './permissions';
import { formatShortName, nowIso, uid } from './utils';
import {
  auth,
  googleProvider,
  isPermissionDeniedError,
  isQuotaExceededError,
  testConnection,
} from '../services/firebase/firebaseApp';
import {
  appendAuditLogToFirestore,
  batchDeleteFirestoreDocs,
  batchUpsertFirestoreDocs,
  checkUserAccess,
  deleteFirestoreDoc,
  emptyDatabaseState,
  fetchDatabaseOnce,
  isBootstrappedAdminEmail,
  subscribeToDatabase,
  upsertFirestoreDoc,
  writeFullDatabaseToFirestore,
} from '../services/firebase/firestoreService';
import {
  DriveSyncOptions,
  employeeSheetId,
  removeRecordFromDrive,
  removeRecordsFromDrive,
  syncRecordToDrive,
  syncRecordsToDrive,
} from '../services/googleDrive/driveSync';

export type FirestoreStatus = 'connected' | 'loading' | 'saving' | 'error';

interface AppContextValue {
  db: DatabaseState;
  settings: AppSettings;
  session: CurrentSession;
  toasts: ToastMessage[];
  activeRoute: string;
  setActiveRoute: (route: string) => void;
  authReady: boolean;
  authUser: User | null;
  authLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isActiveMember: boolean;
  dbLoading: boolean;
  dbEmpty: boolean;
  dbError: string | null;
  firestoreStatus: FirestoreStatus;
  lastLoadedAt: string | null;
  hasLocalCacheToMigrate: boolean;
  migrating: boolean;
  profileModalOpen: boolean;
  setProfileModalOpen: (open: boolean) => void;
  employeeModalId: string | null;
  openEmployeeModal: (employeeId: string) => void;
  closeEmployeeModal: () => void;
  focusedShiftEmployeeId: string | null;
  openEmployeeShifts: (employeeId: string) => void;
  clearFocusedShiftEmployee: () => void;
  loginWithGoogle: () => Promise<{ ok: true } | { ok: false; error: string }>;
  loginAsTest: () => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => Promise<void>;
  refreshFromDb: () => Promise<void>;
  migrateLocalDataToDb: () => Promise<void>;
  seedInitialDataToDb: () => Promise<void>;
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
  pushToast: (type: ToastType, message: string) => void;
  dismissToast: (id: string) => void;
  getEmployeeName: (id: string) => string;
  getEmployeeFullName: (id: string) => string;
  getLocationName: (id: string) => string;
  getActionName: (id: string) => string;
  getDepartmentLabel: (id: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

function formatWriteError(err: unknown): string {
  if (isQuotaExceededError(err)) {
    return 'Перевищено добову квоту Firestore. Квота оновиться наступного дня.';
  }
  if (isPermissionDeniedError(err)) {
    return 'Недостатньо прав для запису в базу даних.';
  }
  return err instanceof Error ? err.message : 'Помилка збереження в базі даних';
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [db, setDb] = useState<DatabaseState>(() => emptyDatabaseState());
  const dbRef = useRef<DatabaseState>(db);
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [testMode, setTestMode] = useState(false);
  const testModeRef = useRef(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isActiveMember, setIsActiveMember] = useState(false);
  const [memberEmployeeId, setMemberEmployeeId] = useState<string | null>(null);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [firestoreStatus, setFirestoreStatus] = useState<FirestoreStatus>('loading');
  const [lastLoadedAt, setLastLoadedAt] = useState<string | null>(null);
  const [hasLocalCacheToMigrate, setHasLocalCacheToMigrate] = useState<boolean>(() =>
    hasLegacyLocalCache()
  );
  const [migrating, setMigrating] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activeRoute, setActiveRoute] = useState<string>('dashboard');
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [employeeModalId, setEmployeeModalId] = useState<string | null>(null);
  const [focusedShiftEmployeeId, setFocusedShiftEmployeeId] = useState<string | null>(null);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  const driveSyncOptions = useMemo<DriveSyncOptions>(
    () => ({
      departmentLabel: (departmentId: string) =>
        dbRef.current.Dictionaries.find((d) => d.id === departmentId)?.label ?? '',
      employeeLabel: (employeeId: string) =>
        dbRef.current.Employees.find((e) => e.id === employeeId)?.fullName ?? '',
      locationLabel: (locationId: string) =>
        dbRef.current.Locations.find((l) => l.id === locationId)?.name ?? '',
      actionLabel: (actionId: string) =>
        dbRef.current.Actions.find((a) => a.id === actionId)?.name ?? '',
      dictionaryLabel: (dictType, key: string) =>
        dbRef.current.Dictionaries.find(
          (d) => !d.isArchived && d.dictType === dictType && (d.key === key || d.id === key)
        )?.label ?? '',
      shiftTypeLabel: (key: string) =>
        getShiftDefinitions(dbRef.current.Dictionaries).find((s) => s.key === key)?.label ?? '',
      locationTypeLabel: (key: string) =>
        getLocationTypeLabel(key, dbRef.current.Dictionaries),
    }),
    []
  );

  useEffect(() => {
    applyThemeToDom(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    if (activeRoute !== 'shifts' && focusedShiftEmployeeId !== null) {
      setFocusedShiftEmployeeId(null);
    }
  }, [activeRoute, focusedShiftEmployeeId]);

  const openEmployeeModal = useCallback((id: string) => {
    if (id) setEmployeeModalId(id);
  }, []);
  const closeEmployeeModal = useCallback(() => setEmployeeModalId(null), []);
  const openEmployeeShifts = useCallback((id: string) => {
    if (!id) return;
    setFocusedShiftEmployeeId(id);
    setActiveRoute('shifts');
  }, []);
  const clearFocusedShiftEmployee = useCallback(() => setFocusedShiftEmployeeId(null), []);

  useEffect(() => {
    const offToast = eventBus.on('toast:push', (toast) => {
      setToasts((prev) => [...prev.slice(-3), toast]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 4200);
    });
    const offNav = eventBus.on('navigate', ({ route }) => setActiveRoute(route));
    return () => {
      offToast();
      offNav();
    };
  }, []);

  const pushToast = useCallback((type: ToastType, message: string) => {
    eventBus.emit('toast:push', { id: uid('toast'), type, message });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (testModeRef.current) return;
      setAuthUser(user);
      setDbError(null);
      if (!user) {
        setIsAdmin(false);
        setIsActiveMember(false);
        setMemberEmployeeId(null);
        setDb(emptyDatabaseState());
        setDbLoading(false);
        setFirestoreStatus('connected');
        setAuthReady(true);
        return;
      }

      setDbLoading(true);
      setFirestoreStatus('loading');
      try {
        const access = await checkUserAccess(user);
        setIsAdmin(access.isAdmin);
        setIsActiveMember(access.isActiveMember);
        setMemberEmployeeId(access.memberEmployeeId);
      } catch (err) {
        setDbError(err instanceof Error ? err.message : 'Не вдалося перевірити права доступу');
        setFirestoreStatus('error');
        setDbLoading(false);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Live Firestore subscriptions scoped to current authenticated user
  useEffect(() => {
    if (testMode) return;
    if (!authReady || !authUser) return;
    setDbLoading(true);
    setFirestoreStatus('loading');
    setDbError(null);

    const unsubscribe = subscribeToDatabase({
      user: authUser,
      isAdmin,
      memberEmployeeId,
      onCollectionUpdate: (sheet, rows) => {
        setDb((prev) => ({
          ...prev,
          [sheet]: rows,
        }));
        setLastLoadedAt(nowIso());
      },
      onReady: () => {
        setDbLoading(false);
        setFirestoreStatus('connected');
      },
      onError: (msg) => {
        setDbError(msg);
        setFirestoreStatus('error');
      },
    });

    return () => {
      unsubscribe();
    };
  }, [authReady, authUser, isAdmin, memberEmployeeId]);

  const dbEmpty = useMemo(() => {
    return (
      !dbLoading &&
      db.Employees.length === 0 &&
      db.Locations.length === 0 &&
      db.Dictionaries.length === 0 &&
      db.Actions.length === 0
    );
  }, [dbLoading, db.Employees.length, db.Locations.length, db.Dictionaries.length, db.Actions.length]);

  const session: CurrentSession = useMemo(() => {
    const email = authUser?.email ?? 'guest@sy5.com';
    const matchingEmp =
      db.Employees.find((e) => !e.isArchived && e.email.toLowerCase() === email.toLowerCase()) ??
      (memberEmployeeId ? db.Employees.find((e) => e.id === memberEmployeeId) : undefined);
    const ur =
      db.UsersRoles.find((u) => !u.isArchived && u.email.toLowerCase() === email.toLowerCase()) ??
      (matchingEmp ? db.UsersRoles.find((u) => !u.isArchived && u.employeeId === matchingEmp.id) : undefined);

    const isBootstrap = isBootstrappedAdminEmail(email);
    const roleKey = isAdmin || isBootstrap ? 'admin' : ur?.systemRole ?? 'employee';
    const rolePerm = db.RolePermissions.find((rp) => rp.roleKey === roleKey);

    return {
      employeeId: matchingEmp?.id ?? memberEmployeeId ?? 'emp-01',
      email,
      fullName: matchingEmp?.fullName ?? authUser?.displayName ?? email,
      roleKey,
      roleName: rolePerm?.roleName ?? (roleKey === 'admin' ? 'Адміністратор' : roleKey),
      allowedLocationIds: isAdmin || isBootstrap ? '*' : ur?.allowedLocationIds ?? matchingEmp?.allowedLocationIds ?? '*',
    };
  }, [authUser, db.Employees, db.UsersRoles, db.RolePermissions, isAdmin, memberEmployeeId]);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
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
    (moduleKey: ModuleKey) => {
      if (isAdmin || session.roleKey === 'admin') {
        return {
          scope: 'all' as const,
          canView: true,
          canCreate: true,
          canEdit: true,
          canArchive: true,
          canExport: true,
          canManage: true,
        };
      }
      const ur =
        db.UsersRoles.find(
          (u) => !u.isArchived && u.email.toLowerCase() === session.email.toLowerCase()
        ) ??
        db.UsersRoles.find((u) => !u.isArchived && u.employeeId === session.employeeId);
      if (ur && !ur.isActive) {
        return {
          scope: 'own' as const,
          canView: false,
          canCreate: false,
          canEdit: false,
          canArchive: false,
          canExport: false,
          canManage: false,
        };
      }
      if (ur && ur.allowedModules && ur.allowedModules.trim() !== '*') {
        const allowed = ur.allowedModules
          .split(',')
          .map((m) => m.trim())
          .filter(Boolean);
        if (!allowed.includes(moduleKey)) {
          return {
            scope: 'own' as const,
            canView: false,
            canCreate: false,
            canEdit: false,
            canArchive: false,
            canExport: false,
            canManage: false,
          };
        }
      }
      return getModulePermission(db.RolePermissions, session.roleKey, moduleKey);
    },
    [db.RolePermissions, db.UsersRoles, session.roleKey, session.email, session.employeeId, isAdmin]
  );

  const appendAudit = useCallback(
    (entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'actorEmail'>) => {
      if (!authUser) return;
      const full: AuditLogEntry = {
        id: uid('aud'),
        timestamp: nowIso(),
        actorEmail: session.email,
        ...entry,
      };
      setDb((prev) => ({
        ...prev,
        AuditLog: [full, ...prev.AuditLog].slice(0, 500),
      }));
      void appendAuditLogToFirestore(full);
    },
    [authUser, session.email]
  );

  const upsertRecord = useCallback(
    <T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
      sheet: SheetName,
      record: T
    ): { ok: true; record: T } | { ok: false; error: string } => {
      const currentList = (dbRef.current[sheet] ?? []) as unknown as Array<Record<string, unknown>>;
      const existing = currentList.find((r) => String(r.id) === record.id);
      const nextRecord: T = {
        ...record,
        version: existing ? Number(existing.version ?? 0) + 1 : Math.max(1, record.version || 1),
        updatedAt: nowIso(),
        updatedBy: session.email,
      };

      const validation = validateRecord<T>(sheet, nextRecord);
      if (!validation.ok) {
        pushToast('error', `Помилка валідації: ${validation.error}`);
        return { ok: false, error: validation.error };
      }

      // Optimistic state update
      setDb((prev) => {
        const list = (prev[sheet] ?? []) as unknown as Array<{ id: string }>;
        const idx = list.findIndex((item) => item.id === nextRecord.id);
        const updatedList =
          idx >= 0
            ? list.map((item, i) => (i === idx ? nextRecord : item))
            : [...list, nextRecord];
        return { ...prev, [sheet]: updatedList };
      });

      if (testMode) {
        setFirestoreStatus('connected');
        return { ok: true, record: nextRecord };
      }

      setFirestoreStatus('saving');
      void upsertFirestoreDoc(sheet, nextRecord as unknown as Record<string, unknown>, session.email)
        .then(() => {
          void syncRecordToDrive(
            settings,
            sheet,
            nextRecord as unknown as Record<string, unknown>,
            driveSyncOptions
          );
          setFirestoreStatus('connected');
          setLastLoadedAt(nowIso());
          if (sheet !== 'AuditLog') {
            appendAudit({
              entityType: sheet,
              entityId: nextRecord.id,
              action: existing
                ? nextRecord.isArchived && !existing.isArchived
                  ? 'archive'
                  : !nextRecord.isArchived && Boolean(existing.isArchived)
                    ? 'restore'
                    : 'update'
                : 'create',
              beforeJson: existing ? JSON.stringify(existing) : '',
              afterJson: JSON.stringify(nextRecord),
            });
          }
        })
        .catch((err) => {
          setFirestoreStatus('error');
          pushToast('error', formatWriteError(err));
        });

      return { ok: true, record: nextRecord };
    },
    [session.email, pushToast, appendAudit, settings, driveSyncOptions, testMode]
  );

  const batchUpsertRecords = useCallback(
    <T extends { id: string; version: number; updatedAt: string; updatedBy: string; isArchived: boolean }>(
      sheet: SheetName,
      records: T[]
    ): { ok: true; count: number } | { ok: false; error: string } => {
      if (records.length === 0) return { ok: true, count: 0 };
      const currentList = (dbRef.current[sheet] ?? []) as unknown as Array<Record<string, unknown>>;
      const existingMap = new Map(currentList.map((r) => [String(r.id), r]));
      const stamped: T[] = [];

      for (const rec of records) {
        const prev = existingMap.get(rec.id);
        const nextRec: T = {
          ...rec,
          version: prev ? Number(prev.version ?? 0) + 1 : Math.max(1, rec.version || 1),
          updatedAt: nowIso(),
          updatedBy: session.email,
        };
        const validation = validateRecord<T>(sheet, nextRec);
        if (!validation.ok) {
          pushToast('error', `Помилка пакетного оновлення: ${validation.error}`);
          return { ok: false, error: validation.error };
        }
        stamped.push(nextRec);
      }

      setDb((prev) => {
        const map = new Map<string, unknown>(
          ((prev[sheet] ?? []) as unknown as Array<{ id: string }>).map((item) => [item.id, item])
        );
        for (const item of stamped) {
          map.set(item.id, item);
        }
        return { ...prev, [sheet]: Array.from(map.values()) };
      });

      if (testMode) {
        setFirestoreStatus('connected');
        return { ok: true, count: stamped.length };
      }

      setFirestoreStatus('saving');
      void batchUpsertFirestoreDocs(
        sheet,
        stamped as unknown as Array<Record<string, unknown>>,
        session.email
      )
        .then(() => {
          void syncRecordsToDrive(
            settings,
            sheet,
            stamped as unknown as Array<Record<string, unknown>>,
            driveSyncOptions
          );
          setFirestoreStatus('connected');
          setLastLoadedAt(nowIso());
          if (sheet !== 'AuditLog') {
            appendAudit({
              entityType: sheet,
              entityId: stamped.length === 1 ? stamped[0].id : `batch-${stamped.length}`,
              action: 'batch_update',
              beforeJson: '',
              afterJson: JSON.stringify({ count: stamped.length }),
            });
          }
        })
        .catch((err) => {
          setFirestoreStatus('error');
          pushToast('error', formatWriteError(err));
        });

      return { ok: true, count: stamped.length };
    },
    [session.email, pushToast, appendAudit, settings, driveSyncOptions, testMode]
  );

  const deleteRecord = useCallback(
    (sheet: SheetName, id: string): { ok: true } | { ok: false; error: string } => {
      const currentList = (dbRef.current[sheet] ?? []) as unknown as Array<Record<string, unknown>>;
      const existing = currentList.find((r) => String(r.id) === id);
      const driveId = sheet === 'Employees' && existing ? employeeSheetId(existing) : id;

      setDb((prev) => ({
        ...prev,
        [sheet]: ((prev[sheet] ?? []) as unknown as Array<{ id: string }>).filter((item) => item.id !== id),
      }));

      if (testMode) {
        setFirestoreStatus('connected');
        return { ok: true };
      }

      setFirestoreStatus('saving');
      void deleteFirestoreDoc(sheet, id)
        .then(() => {
          void removeRecordFromDrive(settings, sheet, driveId);
          setFirestoreStatus('connected');
          setLastLoadedAt(nowIso());
          if (sheet !== 'AuditLog') {
            appendAudit({
              entityType: sheet,
              entityId: id,
              action: 'delete',
              beforeJson: existing ? JSON.stringify(existing) : '',
              afterJson: '',
            });
          }
        })
        .catch((err) => {
          setFirestoreStatus('error');
          pushToast('error', formatWriteError(err));
        });

      return { ok: true };
    },
    [pushToast, appendAudit, settings, testMode]
  );

  const batchDeleteRecords = useCallback(
    (sheet: SheetName, ids: string[]): { ok: true; count: number } | { ok: false; error: string } => {
      if (ids.length === 0) return { ok: true, count: 0 };
      const idSet = new Set(ids);
      const currentList = (dbRef.current[sheet] ?? []) as unknown as Array<Record<string, unknown>>;
      const driveIds =
        sheet === 'Employees'
          ? ids.map((id) => {
              const rec = currentList.find((r) => String(r.id) === id);
              return rec ? employeeSheetId(rec) : id;
            })
          : ids;

      setDb((prev) => ({
        ...prev,
        [sheet]: ((prev[sheet] ?? []) as unknown as Array<{ id: string }>).filter(
          (item) => !idSet.has(item.id)
        ),
      }));

      if (testMode) {
        setFirestoreStatus('connected');
        return { ok: true, count: ids.length };
      }

      setFirestoreStatus('saving');
      void batchDeleteFirestoreDocs(sheet, ids)
        .then(() => {
          void removeRecordsFromDrive(settings, sheet, driveIds);
          setFirestoreStatus('connected');
          setLastLoadedAt(nowIso());
          if (sheet !== 'AuditLog') {
            appendAudit({
              entityType: sheet,
              entityId: `batch-del-${ids.length}`,
              action: 'delete',
              beforeJson: JSON.stringify({ ids: ids.slice(0, 50) }),
              afterJson: '',
            });
          }
        })
        .catch((err) => {
          setFirestoreStatus('error');
          pushToast('error', formatWriteError(err));
        });

      return { ok: true, count: ids.length };
    },
         [pushToast, appendAudit, settings, testMode]
  );

  const loginWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setActiveRoute('dashboard');
      return { ok: true as const };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Не вдалося виконати вхід через Google. Дозвольте спливаючі вікна та спробуйте ще раз.';
      return { ok: false as const, error: message };
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const loginAsTest = useCallback(async () => {
    setAuthLoading(true);
    try {
      testModeRef.current = true;
      setTestMode(true);
      const mockUser = {
        uid: 'test-uid',
        email: 'test@sy5.com',
        displayName: 'Тестовий',
        emailVerified: true,
        isAnonymous: false,
        providerData: [],
        metadata: {},
        refreshToken: '',
        tenantId: null,
        delete: async () => {},
        getIdToken: async () => '',
        getIdTokenResult: async () => ({ token: '', expirationTime: '', issuedAtTime: '', signInProvider: null, claims: {} }),
        reload: async () => {},
        toJSON: () => ({}),
      } as unknown as User;
      setAuthUser(mockUser);
      setIsAdmin(true);
      setIsActiveMember(true);
      setMemberEmployeeId('emp-test');
      setDb(createSeedDatabase());
      setDbLoading(false);
      setDbError(null);
      setFirestoreStatus('connected');
      setLastLoadedAt(nowIso());
      setAuthReady(true);
      setActiveRoute('dashboard');
      return { ok: true as const };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не вдалося увійти в тестовий режим.';
      return { ok: false as const, error: message };
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setProfileModalOpen(false);
    setEmployeeModalId(null);
    if (testModeRef.current) {
      testModeRef.current = false;
      setTestMode(false);
      setAuthUser(null);
      setIsAdmin(false);
      setIsActiveMember(false);
      setMemberEmployeeId(null);
      setDb(emptyDatabaseState());
      setAuthReady(true);
      setDbLoading(false);
      setFirestoreStatus('connected');
      return;
    }
    await signOut(auth);
  }, []);

  const refreshFromDb = useCallback(async () => {
    if (testMode) return;
    if (!authUser) return;
    setFirestoreStatus('loading');
    try {
      const fresh = await fetchDatabaseOnce({ user: authUser, isAdmin, memberEmployeeId });
      setDb(fresh);
      setLastLoadedAt(nowIso());
      setDbError(null);
      setFirestoreStatus('connected');
      pushToast('success', 'Дані оновлено з бази Firestore');
    } catch (err) {
      setFirestoreStatus('error');
      const msg = formatWriteError(err);
      setDbError(msg);
      pushToast('error', msg);
    }
  }, [authUser, isAdmin, memberEmployeeId, pushToast, testMode]);

  const migrateLocalDataToDb = useCallback(async () => {
    if (testMode) return;
    if (!authUser || !isAdmin) return;
    const legacy = readLegacyLocalCache();
    if (!legacy) {
      setHasLocalCacheToMigrate(false);
      pushToast('warning', 'Локальних даних для перенесення не знайдено');
      return;
    }
    setMigrating(true);
    setFirestoreStatus('saving');
    try {
      const count = await writeFullDatabaseToFirestore(legacy, session.email);
      setLastLoadedAt(nowIso());
      setFirestoreStatus('connected');
      setHasLocalCacheToMigrate(hasLegacyLocalCache());
      pushToast('success', `Перенесено ${count} записів у базу даних Firestore`);
    } catch (err) {
      setFirestoreStatus('error');
      pushToast('error', formatWriteError(err));
    } finally {
      setMigrating(false);
    }
  }, [authUser, isAdmin, session.email, pushToast]);

  const seedInitialDataToDb = useCallback(async () => {
    if (testMode) return;
    if (!authUser || !isAdmin) return;
    setMigrating(true);
    setFirestoreStatus('saving');
    try {
      const seed = createSeedDatabase();
      const count = await writeFullDatabaseToFirestore(seed, session.email);
      setLastLoadedAt(nowIso());
      setFirestoreStatus('connected');
      pushToast('success', `Заповнено стартові дані (${count} записів) у Firestore`);
    } catch (err) {
      setFirestoreStatus('error');
      pushToast('error', formatWriteError(err));
    } finally {
      setMigrating(false);
    }
  }, [authUser, isAdmin, session.email, pushToast]);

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

  const value: AppContextValue = {
    db,
    settings,
    session,
    toasts,
    activeRoute,
    setActiveRoute,
    authReady,
    authUser,
    authLoading,
    isAuthenticated: Boolean(authUser),
    isAdmin,
    isActiveMember,
    dbLoading,
    dbEmpty,
    dbError,
    firestoreStatus,
    lastLoadedAt,
    hasLocalCacheToMigrate,
    migrating,
    profileModalOpen,
    setProfileModalOpen,
    employeeModalId,
    openEmployeeModal,
    closeEmployeeModal,
    focusedShiftEmployeeId,
    openEmployeeShifts,
    clearFocusedShiftEmployee,
    loginWithGoogle,
    loginAsTest,
    logout,
    refreshFromDb,
    migrateLocalDataToDb,
    seedInitialDataToDb,
    updateSettings,
    toggleTheme,
    toggleModule,
    can,
    upsertRecord,
    batchUpsertRecords,
    deleteRecord,
    batchDeleteRecords,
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
