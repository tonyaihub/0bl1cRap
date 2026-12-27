import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  AuditLogEntry,
  DatabaseState,
  SheetName,
} from '../../core/types';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  OperationType,
} from './firebaseApp';
import { nowIso } from '../../core/utils';

export const ALL_COLLECTIONS: SheetName[] = [
  'Employees',
  'UsersRoles',
  'Shifts',
  'Assets',
  'Vacations',
  'Locations',
  'LocationAssignments',
  'Actions',
  'DailyLogs',
  'Dictionaries',
  'RolePermissions',
  'AuditLog',
];

const REFERENCE_COLLECTIONS: SheetName[] = [
  'Locations',
  'Actions',
  'Dictionaries',
  'RolePermissions',
];

const SCOPED_MEMBER_COLLECTIONS: SheetName[] = [
  'Shifts',
  'Assets',
  'Vacations',
  'LocationAssignments',
  'DailyLogs',
];

const QUERY_LIMIT = 500;
const BATCH_CHUNK_SIZE = 400;

export function emptyDatabaseState(): DatabaseState {
  return {
    Employees: [],
    Shifts: [],
    Assets: [],
    Vacations: [],
    Dictionaries: [],
    AuditLog: [],
    UsersRoles: [],
    Locations: [],
    Actions: [],
    DailyLogs: [],
    RolePermissions: [],
    LocationAssignments: [],
  };
}

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const lower = email.trim().toLowerCase();
  return lower === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() || lower === 'test@sy5.com';
}

export function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  return cleaned || `rec-${Date.now().toString(36)}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

function clampNum(val: unknown, minVal: number, maxVal: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(minVal, Math.min(maxVal, n));
}

function stripServerMeta<T extends Record<string, unknown>>(raw: T): T {
  const clone: Record<string, unknown> = { ...raw };
  delete clone.serverUpdatedAt;
  return clone as T;
}

function basePayload(rec: Record<string, unknown>, actorEmail: string) {
  const id = sanitizeDocId(String(rec.id ?? ''));
  const version = Math.max(1, Math.floor(clampNum(rec.version, 1, 1_000_000, 1)));
  const updatedAt = clampStr(rec.updatedAt, 64, nowIso()) || nowIso();
  const updatedBy = clampStr(rec.updatedBy || actorEmail, 200, actorEmail || 'system') || 'system';
  const isArchived = Boolean(rec.isArchived);
  return { id, version, updatedAt, updatedBy, isArchived, serverUpdatedAt: serverTimestamp() };
}

export function buildFirestorePayload(
  sheet: SheetName,
  rawRecord: Record<string, unknown>,
  actorEmail: string
): { id: string; payload: Record<string, unknown> } {
  if (sheet === 'AuditLog') {
    const id = sanitizeDocId(String(rawRecord.id ?? `aud-${Date.now().toString(36)}`));
    const validActions = ['create', 'update', 'archive', 'restore', 'delete', 'batch_update', 'conflict_resolved', 'sync'];
    const action = validActions.includes(String(rawRecord.action)) ? String(rawRecord.action) : 'update';
    return {
      id,
      payload: {
        id,
        timestamp: clampStr(rawRecord.timestamp, 64, nowIso()) || nowIso(),
        actorEmail: clampStr(rawRecord.actorEmail || actorEmail, 200, actorEmail || 'system') || 'system',
        entityType: clampStr(rawRecord.entityType, 64, 'Settings') || 'Settings',
        entityId: clampStr(rawRecord.entityId, 128, id) || id,
        action,
        beforeJson: clampStr(rawRecord.beforeJson, 15500, ''),
        afterJson: clampStr(rawRecord.afterJson, 15500, ''),
        serverUpdatedAt: serverTimestamp(),
      },
    };
  }

  const base = basePayload(rawRecord, actorEmail);
  const id = base.id;

  switch (sheet) {
    case 'Employees': {
      const payload: Record<string, unknown> = {
        ...base,
        fullName: clampStr(rawRecord.fullName, 200, 'Співробітник').trim() || 'Співробітник',
        email: clampStr(rawRecord.email, 200, '').trim(),
        phone: clampStr(rawRecord.phone, 64, ''),
        departmentId: clampStr(rawRecord.departmentId, 128, ''),
        roleTitle: clampStr(rawRecord.roleTitle, 200, '').trim(),
        managerId: clampStr(rawRecord.managerId, 128, ''),
        status: ['active', 'vacation', 'sick', 'business_trip', 'inactive', 'dismissed'].includes(String(rawRecord.status))
          ? String(rawRecord.status)
          : 'active',
        hireDate: clampStr(rawRecord.hireDate, 32, ''),
        tags: clampStr(rawRecord.tags, 500, ''),
        notes: clampStr(rawRecord.notes, 2000, ''),
        allowedLocationIds: clampStr(rawRecord.allowedLocationIds, 2000, '*'),
      };
      if (typeof rawRecord.code === 'string') payload.code = clampStr(rawRecord.code, 64);
      if (typeof rawRecord.rank === 'string') payload.rank = clampStr(rawRecord.rank, 120);
      if (typeof rawRecord.callsign === 'string') payload.callsign = clampStr(rawRecord.callsign, 120);
      if (typeof rawRecord.birthDate === 'string') payload.birthDate = clampStr(rawRecord.birthDate, 32);
      if (typeof rawRecord.pinCode === 'string') payload.pinCode = clampStr(rawRecord.pinCode, 32);
      return { id, payload };
    }

    case 'UsersRoles': {
      return {
        id,
        payload: {
          ...base,
          employeeId: sanitizeDocId(String(rawRecord.employeeId ?? 'emp-01')),
          email: clampStr(rawRecord.email, 200, `${id}@sy5.com`).trim() || `${id}@sy5.com`,
          systemRole: clampStr(rawRecord.systemRole, 64, 'employee').trim() || 'employee',
          allowedModules: clampStr(rawRecord.allowedModules, 1000, '*'),
          allowedLocationIds: clampStr(rawRecord.allowedLocationIds, 2000, '*'),
          isActive: Boolean(rawRecord.isActive),
        },
      };
    }

    case 'Shifts': {
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(rawRecord.date ?? ''))
        ? String(rawRecord.date)
        : nowIso().slice(0, 10);
      const payload: Record<string, unknown> = {
        ...base,
        employeeId: sanitizeDocId(String(rawRecord.employeeId ?? 'emp-01')),
        date: dateStr,
        shiftType: clampStr(rawRecord.shiftType, 128, 'day').trim() || 'day',
        plannedHours: clampNum(rawRecord.plannedHours, 0, 24, 0),
        actualHours: clampNum(rawRecord.actualHours, 0, 24, 0),
        status: ['planned', 'confirmed', 'completed', 'cancelled'].includes(String(rawRecord.status))
          ? String(rawRecord.status)
          : 'planned',
        note: clampStr(rawRecord.note, 2000, ''),
      };
      if (typeof rawRecord.locationId === 'string' && rawRecord.locationId.trim()) {
        payload.locationId = clampStr(rawRecord.locationId.trim(), 128);
      }
      return { id, payload };
    }

    case 'Assets': {
      const payload: Record<string, unknown> = {
        ...base,
        employeeId: clampStr(rawRecord.receivedById ?? rawRecord.employeeId, 128, ''),
        issuedById: clampStr(rawRecord.issuedById, 128, ''),
        receivedById: clampStr(rawRecord.receivedById ?? rawRecord.employeeId, 128, ''),
        assetName: clampStr(rawRecord.assetName, 200, 'Майно').trim() || 'Майно',
        category: clampStr(rawRecord.category, 120, 'other').trim() || 'other',
        serialNumber: clampStr(rawRecord.serialNumber, 120, ''),
        quantity: Math.max(1, Math.floor(clampNum(rawRecord.quantity, 1, 100000, 1))),
        unit: ['pcs', 'l', 'kg', 'm'].includes(String(rawRecord.unit)) ? String(rawRecord.unit) : undefined,
        assignedAt: clampStr(rawRecord.assignedAt, 32, ''),
        returnedAt: clampStr(rawRecord.returnedAt, 32, ''),
        condition: ['new', 'good', 'fair', 'damaged'].includes(String(rawRecord.condition))
          ? String(rawRecord.condition)
          : 'good',
        status: ['assigned', 'returned', 'maintenance', 'lost'].includes(String(rawRecord.status))
          ? String(rawRecord.status)
          : 'assigned',
      };
      if (typeof rawRecord.locationId === 'string' && rawRecord.locationId.trim()) {
        payload.locationId = clampStr(rawRecord.locationId.trim(), 128);
      }
      return { id, payload };
    }

    case 'Vacations': {
      const today = nowIso().slice(0, 10);
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(rawRecord.startDate ?? ''))
        ? String(rawRecord.startDate)
        : today;
      const endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(rawRecord.endDate ?? ''))
        ? String(rawRecord.endDate)
        : startDate;
      return {
        id,
        payload: {
          ...base,
          employeeId: sanitizeDocId(String(rawRecord.employeeId ?? 'emp-01')),
          vacationType: ['annual', 'unpaid', 'study', 'additional', 'other'].includes(String(rawRecord.vacationType))
            ? String(rawRecord.vacationType)
            : 'annual',
          startDate,
          endDate,
          daysCount: clampNum(rawRecord.daysCount, 1, 366, 1),
          status: ['planned', 'approved', 'active', 'completed', 'cancelled'].includes(String(rawRecord.status))
            ? String(rawRecord.status)
            : 'planned',
          note: clampStr(rawRecord.note, 2000, ''),
        },
      };
    }

    case 'Locations': {
      const payload: Record<string, unknown> = {
        ...base,
        name: clampStr(rawRecord.name, 200, 'Локація').trim() || 'Локація',
        type: clampStr(rawRecord.type, 128, 'workshop').trim() || 'workshop',
        status: ['active', 'in_development', 'inactive'].includes(String(rawRecord.status))
          ? String(rawRecord.status)
          : 'active',
        address: clampStr(rawRecord.address, 500, ''),
        description: clampStr(rawRecord.description, 2000, ''),
        managerId: clampStr(rawRecord.managerId, 128, ''),
        allowedActionIds: clampStr(rawRecord.allowedActionIds, 2000, ''),
      };
      if (typeof rawRecord.code === 'string') payload.code = clampStr(rawRecord.code, 64);
      return { id, payload };
    }

    case 'LocationAssignments': {
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(rawRecord.startDate ?? ''))
        ? String(rawRecord.startDate)
        : nowIso().slice(0, 10);
      return {
        id,
        payload: {
          ...base,
          locationId: sanitizeDocId(String(rawRecord.locationId ?? 'loc-1')),
          employeeId: sanitizeDocId(String(rawRecord.employeeId ?? 'emp-01')),
          roleOrAction: clampStr(rawRecord.roleOrAction, 200, ''),
          startDate,
          endDate: clampStr(rawRecord.endDate, 32, ''),
          status: ['active', 'planned', 'completed'].includes(String(rawRecord.status))
            ? String(rawRecord.status)
            : 'active',
          note: clampStr(rawRecord.note, 2000, ''),
        },
      };
    }

    case 'Actions': {
      const payload: Record<string, unknown> = {
        ...base,
        name: clampStr(rawRecord.name, 200, 'Дія').trim() || 'Дія',
        category: clampStr(rawRecord.category, 120, ''),
        color: clampStr(rawRecord.color, 32, 'indigo'),
        requiresComment: Boolean(rawRecord.requiresComment),
        isActive: Boolean(rawRecord.isActive),
        notes: clampStr(rawRecord.notes, 2000, ''),
      };
      if (typeof rawRecord.code === 'string') payload.code = clampStr(rawRecord.code, 64);
      if (rawRecord.defaultHours !== undefined && rawRecord.defaultHours !== null) {
        payload.defaultHours = clampNum(rawRecord.defaultHours, 0, 24, 8);
      }
      return { id, payload };
    }

    case 'DailyLogs': {
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(rawRecord.date ?? ''))
        ? String(rawRecord.date)
        : nowIso().slice(0, 10);
      return {
        id,
        payload: {
          ...base,
          date: dateStr,
          employeeId: sanitizeDocId(String(rawRecord.employeeId ?? 'emp-01')),
          locationId: sanitizeDocId(String(rawRecord.locationId ?? 'loc-1')),
          actionId: sanitizeDocId(String(rawRecord.actionId ?? 'act-1')),
          startTime: clampStr(rawRecord.startTime, 16, ''),
          endTime: clampStr(rawRecord.endTime, 16, ''),
          hours: clampNum(rawRecord.hours, 0, 24, 0),
          status: ['in_progress', 'completed'].includes(String(rawRecord.status))
            ? String(rawRecord.status)
            : 'completed',
          comment: clampStr(rawRecord.comment, 2000, ''),
        },
      };
    }

    case 'Dictionaries': {
      const validTypes = ['department', 'roleTitle', 'rank', 'assetCategory', 'vacationType', 'actionCategory', 'shiftType', 'locationType'];
      const payload: Record<string, unknown> = {
        ...base,
        dictType: validTypes.includes(String(rawRecord.dictType)) ? String(rawRecord.dictType) : 'department',
        key: clampStr(rawRecord.key, 128, id).trim() || id,
        label: clampStr(rawRecord.label, 200, id).trim() || id,
        color: clampStr(rawRecord.color, 32, 'indigo'),
        sortOrder: Math.floor(clampNum(rawRecord.sortOrder, 0, 10000, 0)),
        isActive: Boolean(rawRecord.isActive),
      };
      if (rawRecord.defaultHours !== undefined && rawRecord.defaultHours !== null) {
        payload.defaultHours = clampNum(rawRecord.defaultHours, 0, 24, 8);
      }
      if (rawRecord.unit === 'pcs' || rawRecord.unit === 'l' || rawRecord.unit === 'kg' || rawRecord.unit === 'm') {
        payload.unit = rawRecord.unit;
      }
      return { id, payload };
    }

    case 'RolePermissions': {
      const validModules = [
        'Dashboard', 'Employees', 'DailyLogs', 'Shifts', 'Locations', 'LocationAssignments',
        'Actions', 'Assets', 'Vacations', 'Dictionaries', 'AuditLog', 'UsersRoles', 'RolePermissions', 'AdminPanel',
      ];
      return {
        id,
        payload: {
          ...base,
          roleKey: clampStr(rawRecord.roleKey, 64, 'employee').trim() || 'employee',
          roleName: clampStr(rawRecord.roleName, 120, 'Співробітник').trim() || 'Співробітник',
          moduleKey: validModules.includes(String(rawRecord.moduleKey)) ? String(rawRecord.moduleKey) : 'Dashboard',
          scope: ['own', 'location', 'all'].includes(String(rawRecord.scope)) ? String(rawRecord.scope) : 'own',
          canView: Boolean(rawRecord.canView),
          canCreate: Boolean(rawRecord.canCreate),
          canEdit: Boolean(rawRecord.canEdit),
          canArchive: Boolean(rawRecord.canArchive),
          canExport: Boolean(rawRecord.canExport),
          canManage: Boolean(rawRecord.canManage),
        },
      };
    }
  }
}

export async function checkUserAccess(user: User): Promise<{
  isAdmin: boolean;
  memberEmployeeId: string | null;
  isActiveMember: boolean;
}> {
  if (isBootstrappedAdminEmail(user.email)) {
    return { isAdmin: true, memberEmployeeId: null, isActiveMember: true };
  }

  let isAdmin = false;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    isAdmin = adminSnap.exists();
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.GET, `admins/${user.uid}`);
    }
  }

  let memberEmployeeId: string | null = null;
  let isActiveMember = false;
  try {
    const memberSnap = await getDoc(doc(db, 'members', user.uid));
    if (memberSnap.exists()) {
      const data = memberSnap.data();
      isActiveMember = data.isActive === true;
      if (typeof data.employeeId === 'string' && data.employeeId.trim()) {
        memberEmployeeId = data.employeeId.trim();
      }
    }
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.GET, `members/${user.uid}`);
    }
  }

  return { isAdmin, memberEmployeeId, isActiveMember: isAdmin || isActiveMember };
}

export function subscribeToDatabase(params: {
  user: User;
  isAdmin: boolean;
  memberEmployeeId: string | null;
  onCollectionUpdate: (sheet: SheetName, rows: Array<Record<string, unknown>>) => void;
  onReady: () => void;
  onError: (message: string) => void;
}): Unsubscribe {
  const { user, isAdmin, memberEmployeeId, onCollectionUpdate, onReady, onError } = params;
  const unsubscribes: Unsubscribe[] = [];
  const pending = new Set<SheetName>();
  let readyFired = false;

  const markSettled = (sheet: SheetName) => {
    pending.delete(sheet);
    if (!readyFired && pending.size === 0) {
      readyFired = true;
      onReady();
    }
  };

  const attach = (sheet: SheetName, q: ReturnType<typeof query>) => {
    pending.add(sheet);
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) =>
          stripServerMeta({ id: d.id, ...(d.data() as Record<string, unknown>) })
        );
        onCollectionUpdate(sheet, rows);
        markSettled(sheet);
      },
      (err) => {
        markSettled(sheet);
        onError(err.message || `Помилка читання колекції ${sheet}`);
        try {
          handleFirestoreError(err, OperationType.LIST, sheet);
        } catch {
          // logged with structured JSON context above
        }
      }
    );
    unsubscribes.push(unsub);
  };

  if (isAdmin) {
    for (const sheet of ALL_COLLECTIONS) {
      attach(sheet, query(collection(db, sheet), limit(QUERY_LIMIT)));
    }
  } else {
    const email = user.email ?? '';
    if (email) {
      attach('Employees', query(collection(db, 'Employees'), where('email', '==', email), limit(20)));
      attach('UsersRoles', query(collection(db, 'UsersRoles'), where('email', '==', email), limit(20)));
    }
    if (memberEmployeeId) {
      for (const sheet of REFERENCE_COLLECTIONS) {
        attach(sheet, query(collection(db, sheet), where('isArchived', '==', false), limit(QUERY_LIMIT)));
      }
      for (const sheet of SCOPED_MEMBER_COLLECTIONS) {
        attach(
          sheet,
          query(collection(db, sheet), where('employeeId', '==', memberEmployeeId), limit(QUERY_LIMIT))
        );
      }
    }
  }

  if (pending.size === 0) {
    readyFired = true;
    onReady();
  }

  return () => {
    unsubscribes.forEach((u) => u());
  };
}

export async function fetchDatabaseOnce(params: {
  user: User;
  isAdmin: boolean;
  memberEmployeeId: string | null;
}): Promise<DatabaseState> {
  const { user, isAdmin, memberEmployeeId } = params;
  const result = emptyDatabaseState();
  const tasks: Array<{ sheet: SheetName; q: ReturnType<typeof query> }> = [];

  if (isAdmin) {
    for (const sheet of ALL_COLLECTIONS) {
      tasks.push({ sheet, q: query(collection(db, sheet), limit(QUERY_LIMIT)) });
    }
  } else {
    const email = user.email ?? '';
    if (email) {
      tasks.push({ sheet: 'Employees', q: query(collection(db, 'Employees'), where('email', '==', email), limit(20)) });
      tasks.push({ sheet: 'UsersRoles', q: query(collection(db, 'UsersRoles'), where('email', '==', email), limit(20)) });
    }
    if (memberEmployeeId) {
      for (const sheet of REFERENCE_COLLECTIONS) {
        tasks.push({ sheet, q: query(collection(db, sheet), where('isArchived', '==', false), limit(QUERY_LIMIT)) });
      }
      for (const sheet of SCOPED_MEMBER_COLLECTIONS) {
        tasks.push({
          sheet,
          q: query(collection(db, sheet), where('employeeId', '==', memberEmployeeId), limit(QUERY_LIMIT)),
        });
      }
    }
  }

  await Promise.all(
    tasks.map(async ({ sheet, q }) => {
      try {
        const snap = await getDocs(q);
        const rows = snap.docs.map((d) =>
          stripServerMeta({ id: d.id, ...(d.data() as Record<string, unknown>) })
        );
        (result as unknown as Record<string, unknown[]>)[sheet] = rows;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, sheet);
      }
    })
  );

  return result;
}

export async function upsertFirestoreDoc(
  sheet: SheetName,
  record: Record<string, unknown>,
  actorEmail: string
): Promise<void> {
  const { id, payload } = buildFirestorePayload(sheet, record, actorEmail);
  const path = `${sheet}/${id}`;
  try {
    await setDoc(doc(db, sheet, id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchUpsertFirestoreDocs(
  sheet: SheetName,
  records: Array<Record<string, unknown>>,
  actorEmail: string
): Promise<void> {
  if (records.length === 0) return;
  for (let i = 0; i < records.length; i += BATCH_CHUNK_SIZE) {
    const chunk = records.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const rec of chunk) {
      const { id, payload } = buildFirestorePayload(sheet, rec, actorEmail);
      batch.set(doc(db, sheet, id), payload);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, sheet);
    }
  }
}

export async function deleteFirestoreDoc(sheet: SheetName, id: string): Promise<void> {
  const safeId = sanitizeDocId(id);
  const path = `${sheet}/${safeId}`;
  try {
    await deleteDoc(doc(db, sheet, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function batchDeleteFirestoreDocs(sheet: SheetName, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  for (let i = 0; i < ids.length; i += BATCH_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.delete(doc(db, sheet, sanitizeDocId(id)));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, sheet);
    }
  }
}

export async function appendAuditLogToFirestore(entry: AuditLogEntry): Promise<void> {
  const { id, payload } = buildFirestorePayload(
    'AuditLog',
    entry as unknown as Record<string, unknown>,
    entry.actorEmail
  );
  try {
    await setDoc(doc(db, 'AuditLog', id), payload);
  } catch (err) {
    // Non-blocking audit logging should still surface rich error info in console
    try {
      handleFirestoreError(err, OperationType.CREATE, `AuditLog/${id}`);
    } catch {
      // swallow so primary mutation toast stays accurate
    }
  }
}

export async function writeFullDatabaseToFirestore(
  data: DatabaseState,
  actorEmail: string
): Promise<number> {
  let total = 0;
  for (const sheet of ALL_COLLECTIONS) {
    const list = (data[sheet] ?? []) as unknown as Array<Record<string, unknown>>;
    if (list.length === 0) continue;
    await batchUpsertFirestoreDocs(sheet, list, actorEmail);
    total += list.length;
  }
  return total;
}
