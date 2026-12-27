import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Save,
  Database,
  Upload,
  Sparkles,
  Trash2,
  Pencil,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RotateCcw,
  Shield,
  Search,
} from 'lucide-react';
import {
  ActionItem,
  AssetUnit,
  DictType,
  DictionaryItem,
  Employee,
  LocationItem,
  LocationStatus,
  LocationType,
  ModuleKey,
  PermissionScope,
  RolePermission,
  UserRole,
} from '../../core/types';
import { useApp } from '../../core/appContext';
import { buildRolePermissions } from '../../core/seedData';
import { DEFAULT_LOCATION_TYPES, getLocationTypeDefinitions, getLocationTypeLabel } from '../../core/locationTypes';
import { Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, StatusTag, Textarea } from '../../core/ui';
import { ACTION_COLOR_STYLES, cn, formatDateTimeRu, formatShortName, generatePinCode, nowIso, parseCsvIds, todayIso, uid } from '../../core/utils';

const MATRIX_MODULES: Array<{ key: ModuleKey; label: string; group: string }> = [
  { key: 'Dashboard', label: 'Дашборд', group: 'Основні' },
  { key: 'DailyLogs', label: 'Щоденні відмітки', group: 'Основні' },
  { key: 'Employees', label: 'Персонал', group: 'Персонал та графік' },
  { key: 'Shifts', label: 'Графік', group: 'Персонал та графік' },
  { key: 'Vacations', label: 'Відпустки', group: 'Персонал та графік' },
  { key: 'Locations', label: 'Локації', group: 'Локації та роботи' },
  { key: 'LocationAssignments', label: 'Призначення на локації', group: 'Локації та роботи' },
  { key: 'Actions', label: 'Дії / Види робіт', group: 'Локації та роботи' },
  { key: 'Assets', label: 'Майно', group: 'Локації та роботи' },
  { key: 'Dictionaries', label: 'Довідники', group: 'Адміністрування' },
  { key: 'UsersRoles', label: 'Користувачі та ролі', group: 'Адміністрування' },
  { key: 'RolePermissions', label: 'Матриця прав', group: 'Адміністрування' },
  { key: 'AuditLog', label: 'Журнал змін', group: 'Адміністрування' },
  { key: 'AdminPanel', label: 'Адмін-панель', group: 'Адміністрування' },
];

export function AdminView() {
  const {
    db,
    firestoreStatus,
    lastLoadedAt,
    dbError,
    hasLocalCacheToMigrate,
    migrating,
    can,
    session,
    upsertRecord,
    batchUpsertRecords,
    deleteRecord,
    batchDeleteRecords,
    refreshFromDb,
    migrateLocalDataToDb,
    seedInitialDataToDb,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<'users' | 'departments' | 'ranks' | 'locations' | 'locationTypes' | 'actions' | 'dictionaries' | 'matrix' | 'database'>('users');

  // RBAC guard
  if (!can('AdminPanel').canManage) {
    return (
      <EmptyState
        title="Доступ обмежено"
        description="Розділ «Адмін-панель» доступний лише користувачам із правом AdminPanel.canManage. Перемкніть роль у верхній панелі, щоб перевірити права."
      />
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Адмін-панель</h1>
        <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
          Керування користувачами, локаціями, видами робіт, довідниками, динамічною матрицею прав та базою даних
        </p>
      </div>

      {/* Tabs */}
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1">
        {(
          [
            ['users', 'Співробітники та ролі'],
            ['departments', 'Відділи'],
            ['ranks', 'Звання'],
            ['locations', 'Локації'],
            ['locationTypes', "Типи об'єкта"],
            ['actions', 'Дії / Види робіт'],
            ['dictionaries', 'Довідники'],
            ['matrix', 'Матриця прав'],
            ['database', 'База даних'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'shrink-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
              tab === key
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <UsersRolesTab
          db={db}
          sessionEmail={session.email}
          currentEmployeeId={session.employeeId}
          upsertRecord={upsertRecord}
          deleteRecord={deleteRecord}
          batchDeleteRecords={batchDeleteRecords}
          pushToast={pushToast}
        />
      )}
      {tab === 'departments' && (
        <DictionariesTab
          db={db}
          perm={can('Dictionaries')}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
          deleteRecord={deleteRecord}
          pushToast={pushToast}
          fixedDictType="department"
        />
      )}
      {tab === 'ranks' && (
        <DictionariesTab
          db={db}
          perm={can('Dictionaries')}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
          deleteRecord={deleteRecord}
          pushToast={pushToast}
          fixedDictType="rank"
        />
      )}
      {tab === 'locations' && (
        <LocationsTab
          db={db}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
          deleteRecord={deleteRecord}
          pushToast={pushToast}
        />
      )}
      {tab === 'locationTypes' && (
        <LocationTypesTab
          db={db}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
          batchUpsertRecords={batchUpsertRecords}
          deleteRecord={deleteRecord}
          pushToast={pushToast}
        />
      )}
      {tab === 'actions' && (
        <ActionsTab
          db={db}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
          deleteRecord={deleteRecord}
          pushToast={pushToast}
        />
      )}
      {tab === 'dictionaries' && (
        <DictionariesTab
          db={db}
          perm={can('Dictionaries')}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
          deleteRecord={deleteRecord}
          pushToast={pushToast}
        />
      )}
      {tab === 'matrix' && (
        <PermissionMatrixTab
          permissions={db.RolePermissions}
          sessionEmail={session.email}
          currentRoleKey={session.roleKey}
          batchUpsertRecords={batchUpsertRecords}
          batchDeleteRecords={batchDeleteRecords}
          pushToast={pushToast}
        />
      )}
      {tab === 'database' && (
        <DatabaseTab
          db={db}
          firestoreStatus={firestoreStatus}
          lastLoadedAt={lastLoadedAt}
          dbError={dbError}
          hasLocalCacheToMigrate={hasLocalCacheToMigrate}
          migrating={migrating}
          refreshFromDb={refreshFromDb}
          migrateLocalDataToDb={migrateLocalDataToDb}
          seedInitialDataToDb={seedInitialDataToDb}
        />
      )}
    </div>
  );
}

const DICT_LABELS: Record<DictType, string> = {
  department: 'Відділи',
  roleTitle: 'Посади',
  rank: 'Звання',
  assetCategory: 'Категорії майна',
  vacationType: 'Типи відпусток',
  actionCategory: 'Категорії дій',
  shiftType: 'Типи зайнятості',
  locationType: "Типи об'єкта",
};

const ASSET_UNIT_LABELS: Record<AssetUnit, string> = {
  pcs: 'Штука',
  l: 'Літр',
  kg: 'Кілограм',
  m: 'Метр',
};

/* ---------- Dictionaries Tab ---------- */
function DictionariesTab({
  db,
  perm,
  sessionEmail,
  upsertRecord,
  deleteRecord,
  pushToast,
  fixedDictType,
}: {
  db: ReturnType<typeof useApp>['db'];
  perm: ReturnType<ReturnType<typeof useApp>['can']>;
  sessionEmail: string;
  upsertRecord: ReturnType<typeof useApp>['upsertRecord'];
  deleteRecord: ReturnType<typeof useApp>['deleteRecord'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
  fixedDictType?: DictType;
}) {
  const [selectedDictType, setSelectedDictType] = useState<DictType>('department');
  const dictType = fixedDictType ?? selectedDictType;
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DictionaryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DictionaryItem | null>(null);
  const [label, setLabel] = useState('');
  const [key, setKey] = useState('');
  const [color, setColor] = useState('indigo');
  const [unit, setUnit] = useState<AssetUnit>('pcs');

  const items = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === dictType).sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries, dictType]
  );

  const openCreateModal = () => {
    setEditingItem(null);
    setLabel('');
    setKey('');
    setColor('indigo');
    setUnit('pcs');
    setModalOpen(true);
  };

  const openEditModal = (item: DictionaryItem) => {
    setEditingItem(item);
    setLabel(item.label);
    setKey(item.key);
    setColor(item.color || 'indigo');
    setUnit(item.unit ?? 'pcs');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const record: DictionaryItem = editingItem
      ? {
          ...editingItem,
          key: key.trim() || label.trim().toLowerCase().replace(/\s+/g, '_'),
          label: label.trim(),
          color,
          ...(dictType === 'assetCategory' ? { unit } : {}),
        }
      : {
          id: uid('dict'),
          dictType,
          key: key.trim() || label.trim().toLowerCase().replace(/\s+/g, '_'),
          label: label.trim(),
          color,
          sortOrder: items.length + 1,
          isActive: true,
          ...(dictType === 'assetCategory' ? { unit } : {}),
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };
    const res = upsertRecord('Dictionaries', record);
    if (res.ok) {
      pushToast('success', editingItem ? 'Елемент довідника оновлено' : 'Елемент довідника додано');
      setEditingItem(null);
      setLabel('');
      setKey('');
      setModalOpen(false);
    }
  };

  const confirmDeleteItem = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('Dictionaries', deleteTarget.id);
    if (res.ok) {
      pushToast('success', `Елемент «${deleteTarget.label}» видалено`);
    }
    setDeleteTarget(null);
  };

  return (
    <>
      <Card className="p-3 space-y-3 sm:p-5 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {fixedDictType ? (
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {DICT_LABELS[fixedDictType]}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Додавання, редагування та керування списком «{DICT_LABELS[fixedDictType]}»
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              {(Object.entries(DICT_LABELS) as Array<[DictType, string]>).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSelectedDictType(k)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    dictType === k
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
          {perm.canCreate && (
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Додати
            </Button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Назва</th>
                {dictType === 'assetCategory' && (
                  <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Обсяг / од. вим.</th>
                )}
                <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Статус</th>
                {(perm.canEdit || perm.canArchive) && <th className="px-3 py-2 sm:px-4 sm:py-2.5 text-right font-medium">Дії</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={(dictType === 'assetCategory' ? 3 : 2) + (perm.canEdit || perm.canArchive ? 1 : 0)}
                    className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Записів ще немає. Натисніть «Додати», щоб створити перший елемент.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium text-slate-900 dark:text-slate-100">{item.label}</td>
                  {dictType === 'assetCategory' && (
                    <td className="px-3 py-2 sm:px-4 sm:py-2.5">
                      {perm.canEdit ? (
                        <Select
                          value={item.unit ?? 'pcs'}
                          onChange={(e) => {
                            upsertRecord('Dictionaries', { ...item, unit: e.target.value as AssetUnit });
                            pushToast('success', 'Одиницю вимірювання оновлено');
                          }}
                          className="h-8 w-36 text-xs"
                        >
                          {(Object.entries(ASSET_UNIT_LABELS) as Array<[AssetUnit, string]>).map(([uKey, uLabel]) => (
                            <option key={uKey} value={uKey}>
                              {uLabel}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                          {ASSET_UNIT_LABELS[item.unit ?? 'pcs']}
                        </span>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2 sm:px-4 sm:py-2.5">
                    <StatusTag tone={item.isActive ? 'emerald' : 'slate'}>{item.isActive ? 'Активний' : 'Прихований'}</StatusTag>
                  </td>
                  {(perm.canEdit || perm.canArchive) && (
                    <td className="px-3 py-2 sm:px-4 sm:py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {perm.canEdit && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(item)}
                              title="Редагувати"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                upsertRecord('Dictionaries', { ...item, isActive: !item.isActive });
                              }}
                              title={item.isActive ? 'Приховати' : 'Показати'}
                            >
                              {item.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </Button>
                          </>
                        )}
                        {(perm.canArchive || perm.canEdit) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(item)}
                            title="Видалити"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? `Редагувати «${editingItem.label}»` : `Додати до «${DICT_LABELS[dictType]}»`}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Назва" required>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} required />
          </Field>
          <Field label="Ключ (латиниця)">
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="auto" />
          </Field>
          {dictType === 'assetCategory' && (
            <Field label="Обсяг / одиниця вимірювання" required>
              <Select value={unit} onChange={(e) => setUnit(e.target.value as AssetUnit)}>
                {(Object.entries(ASSET_UNIT_LABELS) as Array<[AssetUnit, string]>).map(([uKey, uLabel]) => (
                  <option key={uKey} value={uKey}>
                    {uLabel}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Колір">
            <Select value={color} onChange={(e) => setColor(e.target.value)}>
              <option value="indigo">indigo</option>
              <option value="emerald">emerald</option>
              <option value="amber">amber</option>
              <option value="sky">sky</option>
              <option value="rose">rose</option>
              <option value="slate">slate</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              {editingItem ? 'Зберегти' : 'Додати'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити елемент довідника?"
        message={
          deleteTarget
            ? `Елемент «${deleteTarget.label}» буде видалено з довідника «${DICT_LABELS[dictType]}».`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteItem}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}

/* ---------- Tab 1: Users & Roles ---------- */
function UsersRolesTab({
  db,
  sessionEmail,
  currentEmployeeId,
  upsertRecord,
  deleteRecord,
  batchDeleteRecords,
  pushToast,
}: {
  db: ReturnType<typeof useApp>['db'];
  sessionEmail: string;
  currentEmployeeId: string;
  upsertRecord: ReturnType<typeof useApp>['upsertRecord'];
  deleteRecord: ReturnType<typeof useApp>['deleteRecord'];
  batchDeleteRecords: ReturnType<typeof useApp>['batchDeleteRecords'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const { openEmployeeModal, getDepartmentLabel } = useApp();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [editorTab, setEditorTab] = useState<'profile' | 'access'>('profile');
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [showPin, setShowPin] = useState(false);

  // Employee fields
  const [empForm, setEmpForm] = useState<Partial<Employee>>({});
  // Access fields
  const [roleKey, setRoleKey] = useState('employee');
  const [accessActive, setAccessActive] = useState(true);
  const [allowedModulesRaw, setAllowedModulesRaw] = useState('*');
  const [allowedLocationsRaw, setAllowedLocationsRaw] = useState('*');

  const roles = useMemo(() => {
    const map = new Map<string, string>();
    for (const rp of db.RolePermissions) {
      if (!rp.isArchived) map.set(rp.roleKey, rp.roleName);
    }
    if (!map.has('admin')) map.set('admin', 'Адміністратор');
    if (!map.has('employee')) map.set('employee', 'Співробітник');
    return Array.from(map.entries());
  }, [db.RolePermissions]);

  const departments = useMemo(
    () => db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'department' && d.isActive),
    [db.Dictionaries]
  );

  const roleTitles = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'roleTitle' && d.isActive).sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries]
  );

  const ranks = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'rank' && d.isActive).sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries]
  );

  const activeLocations = useMemo(
    () => db.Locations.filter((l) => !l.isArchived),
    [db.Locations]
  );

  const employees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.Employees.filter((e) => !e.isArchived).filter(
      (e) =>
        !q ||
        e.fullName.toLowerCase().includes(q) ||
        (e.rank ?? '').toLowerCase().includes(q) ||
        (e.callsign ?? '').toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.phone.toLowerCase().includes(q)
    );
  }, [db.Employees, search]);

  const openCreateUser = () => {
    setEditingEmp(null);
    setEditorTab('profile');
    setShowPin(false);
    setEmpForm({
      code: `T-${String(db.Employees.length + 1).padStart(3, '0')}`,
      fullName: '',
      rank: '',
      callsign: '',
      birthDate: '',
      email: '',
      phone: '',
      departmentId: departments[0]?.id ?? '',
      roleTitle: '',
      managerId: db.Employees.find((e) => !e.isArchived)?.id ?? '',
      status: 'active',
      hireDate: todayIso(),
      tags: '',
      notes: '',
      pinCode: generatePinCode(),
      allowedLocationIds: '*',
    });
    setRoleKey('employee');
    setAccessActive(true);
    setAllowedModulesRaw('*');
    setAllowedLocationsRaw('*');
    setModalOpen(true);
  };

  const openEditor = (emp: Employee) => {
    const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === emp.id);
    setEditingEmp(emp);
    setEditorTab('profile');
    setShowPin(false);
    setEmpForm({
      ...emp,
      code: emp.code ?? '',
      rank: emp.rank ?? '',
      callsign: emp.callsign ?? '',
      birthDate: emp.birthDate ?? '',
      email: emp.email ?? '',
      phone: emp.phone ?? '',
      departmentId: emp.departmentId ?? '',
      roleTitle: emp.roleTitle ?? '',
      managerId: emp.managerId ?? '',
      hireDate: emp.hireDate ?? '',
      tags: emp.tags ?? '',
      notes: emp.notes ?? '',
      pinCode: emp.pinCode ?? '',
    });
    setRoleKey(ur?.systemRole ?? 'employee');
    setAccessActive(ur ? ur.isActive : true);
    setAllowedModulesRaw(ur?.allowedModules || '*');
    setAllowedLocationsRaw(ur?.allowedLocationIds || emp.allowedLocationIds || '*');
    setModalOpen(true);
  };

  const toggleCsvItem = (
    raw: string,
    allIds: string[],
    id: string,
    setter: (next: string) => void
  ) => {
    const cur = raw.trim() === '*' ? allIds : parseCsvIds(raw).filter((x) => x !== '*');
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    if (allIds.length > 0 && next.length === allIds.length) {
      setter('*');
    } else {
      setter(next.join(','));
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const fullName = (empForm.fullName ?? '').trim();
    const roleTitle = (empForm.roleTitle ?? '').trim();
    if (!fullName) {
      setEditorTab('profile');
      pushToast('error', 'Вкажіть ПІБ користувача');
      return;
    }

    const empId = editingEmp?.id ?? uid('emp');
    const cleanEmail = (empForm.email ?? '').trim();
    const cleanLocs = allowedLocationsRaw.trim() || '*';
    const cleanMods = allowedModulesRaw.trim() || '*';

    const empRecord: Employee = editingEmp
      ? {
          ...editingEmp,
          code: empForm.code ?? '',
          fullName,
          rank: empForm.rank ?? '',
          callsign: empForm.callsign ?? '',
          birthDate: empForm.birthDate ?? '',
          email: cleanEmail,
          phone: empForm.phone ?? '',
          departmentId: empForm.departmentId ?? '',
          roleTitle,
          managerId: empForm.managerId ?? '',
          hireDate: empForm.hireDate ?? '',
          tags: '',
          notes: empForm.notes ?? '',
          allowedLocationIds: cleanLocs,
          pinCode: empForm.pinCode ?? '',
        }
      : {
          id: empId,
          code: empForm.code || `T-${String(db.Employees.length + 1).padStart(3, '0')}`,
          fullName,
          rank: empForm.rank ?? '',
          callsign: empForm.callsign ?? '',
          birthDate: empForm.birthDate ?? '',
          email: cleanEmail,
          phone: empForm.phone ?? '',
          departmentId: empForm.departmentId ?? '',
          roleTitle,
          managerId: empForm.managerId ?? '',
          status: 'active',
          hireDate: empForm.hireDate ?? todayIso(),
          tags: empForm.tags ?? '',
          notes: empForm.notes ?? '',
          allowedLocationIds: cleanLocs,
          pinCode: empForm.pinCode || generatePinCode(),
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };

    const empRes = upsertRecord('Employees', empRecord);
    if (!empRes.ok) return;

    const existingUr = db.UsersRoles.find((u) => u.employeeId === empId);
    const urEmail = cleanEmail || existingUr?.email || `${empId}@sy5.com`;
    const urRecord: UserRole = existingUr
      ? {
          ...existingUr,
          email: urEmail,
          systemRole: roleKey,
          allowedModules: cleanMods,
          allowedLocationIds: cleanLocs,
          isActive: accessActive,
        }
      : {
          id: uid('ur'),
          employeeId: empId,
          email: urEmail,
          systemRole: roleKey,
          allowedModules: cleanMods,
          allowedLocationIds: cleanLocs,
          isActive: accessActive,
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };

    upsertRecord('UsersRoles', urRecord);
    pushToast(
      'success',
      editingEmp ? `Дані та доступ для «${fullName}» оновлено` : `Користувача «${fullName}» створено`
    );
    setModalOpen(false);
  };

  const confirmDeleteUser = () => {
    if (!deleteTarget) return;
    if (deleteTarget.id === currentEmployeeId) {
      pushToast('warning', 'Не можна видалити поточного користувача');
      setDeleteTarget(null);
      return;
    }
    const res = deleteRecord('Employees', deleteTarget.id);
    if (res.ok) {
      const urIds = db.UsersRoles.filter((u) => u.employeeId === deleteTarget.id).map((u) => u.id);
      if (urIds.length > 0) {
        batchDeleteRecords('UsersRoles', urIds);
      }
      pushToast('success', `Користувача «${formatShortName(deleteTarget.fullName)}» видалено`);
    }
    setDeleteTarget(null);
  };

  const allModuleKeys = useMemo(() => MATRIX_MODULES.map((m) => m.key), []);
  const allLocationIds = useMemo(() => activeLocations.map((l) => l.id), [activeLocations]);
  const selectedModules = allowedModulesRaw.trim() === '*' ? allModuleKeys : parseCsvIds(allowedModulesRaw);
  const selectedLocations = allowedLocationsRaw.trim() === '*' ? allLocationIds : parseCsvIds(allowedLocationsRaw);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Пошук ПІБ, email, позивний, посада..."
            className="pl-9"
          />
        </div>
        <Button variant="primary" size="sm" onClick={openCreateUser}>
          <Plus className="h-4 w-4" />
          Додати користувача
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Користувач</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Email / Телефон</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Відділ</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Роль</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Доступ</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 text-right font-medium">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {employees.map((emp) => {
                const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === emp.id);
                const roleLabel = roles.find(([k]) => k === (ur?.systemRole ?? 'employee'))?.[1] ?? 'Співробітник';
                const isActive = ur ? ur.isActive : true;
                const locsLabel =
                  !ur || ur.allowedLocationIds === '*'
                    ? 'Усі локації'
                    : `${parseCsvIds(ur.allowedLocationIds).length} лок.`;
                return (
                  <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                    <td className="px-3 py-2 sm:px-4 sm:py-3">
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(emp.id)}
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left"
                      >
                        {formatShortName(emp.fullName)}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {[emp.rank, emp.callsign, emp.roleTitle].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs">
                      <div className="text-slate-800 dark:text-slate-200">{emp.email || '—'}</div>
                      <div className="text-slate-500 tabular-nums">{emp.phone || '—'}</div>
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-600 dark:text-slate-400">
                      {emp.departmentId ? getDepartmentLabel(emp.departmentId) : '—'}
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3">
                      <StatusTag tone={ur?.systemRole === 'admin' ? 'indigo' : ur?.systemRole === 'manager' ? 'emerald' : 'slate'}>
                        {roleLabel}
                      </StatusTag>
                      <div className="mt-1 text-[11px] text-slate-500">{locsLabel}</div>
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3">
                      <StatusTag tone={isActive ? 'emerald' : 'rose'}>
                        {isActive ? 'Увімкнено' : 'Вимкнено'}
                      </StatusTag>
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEditor(emp)}>
                          <Pencil className="h-3.5 w-3.5" />
                          Редагувати
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={emp.id === currentEmployeeId}
                          onClick={() => setDeleteTarget(emp)}
                          title={
                            emp.id === currentEmployeeId
                              ? 'Не можна видалити поточного користувача'
                              : 'Видалити користувача'
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingEmp ? `Редагування користувача: ${editingEmp.fullName}` : 'Новий користувач'}
        subtitle="Повні дані профілю, ролі, дозволи на модулі, локації та параметри безпеки"
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(
              [
                ['profile', 'Особисті дані'],
                ['access', 'Доступ, роль і безпека'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setEditorTab(k)}
                className={cn(
                  'flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  editorTab === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                )}
              >
                {lbl}
              </button>
            ))}
          </div>

          {editorTab === 'profile' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Field label="ПІБ" required>
                  <Input
                    value={empForm.fullName ?? ''}
                    onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                    required
                  />
                </Field>
              </div>
              <Field label="id">
                <Input
                  value={empForm.code ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, code: e.target.value })}
                  placeholder="T-001"
                />
              </Field>
              <Field label="Посада">
                <Input
                  value={empForm.roleTitle ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, roleTitle: e.target.value })}
                  list="admin-role-titles-list"
                />
                <datalist id="admin-role-titles-list">
                  {roleTitles.map((r) => (
                    <option key={r.id} value={r.label} />
                  ))}
                </datalist>
              </Field>
              <Field label="Звання">
                <Input
                  value={empForm.rank ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, rank: e.target.value })}
                  list="admin-ranks-list"
                />
                <datalist id="admin-ranks-list">
                  {ranks.map((r) => (
                    <option key={r.id} value={r.label} />
                  ))}
                </datalist>
              </Field>
              <Field label="Позивний">
                <Input
                  value={empForm.callsign ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, callsign: e.target.value })}
                />
              </Field>
              <Field label="Email для входу / прив'язки">
                <Input
                  type="email"
                  value={empForm.email ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                  placeholder="name@gmail.com"
                />
              </Field>
              <Field label="Телефон">
                <Input
                  value={empForm.phone ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                  placeholder="+380..."
                />
              </Field>
              <Field label="Відділ">
                <Select
                  value={empForm.departmentId ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, departmentId: e.target.value })}
                >
                  <option value="">Не вказано</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Керівник">
                <Select
                  value={empForm.managerId ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, managerId: e.target.value })}
                >
                  <option value="">Немає</option>
                  {db.Employees.filter((e) => !e.isArchived && e.id !== editingEmp?.id).map((e) => (
                    <option key={e.id} value={e.id}>
                      {formatShortName(e.fullName)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="День народження">
                <Input
                  type="date"
                  value={empForm.birthDate ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, birthDate: e.target.value })}
                />
              </Field>
              <Field label="Дата прийому">
                <Input
                  type="date"
                  value={empForm.hireDate ?? ''}
                  onChange={(e) => setEmpForm({ ...empForm, hireDate: e.target.value })}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Примітки">
                  <Textarea
                    rows={2}
                    value={empForm.notes ?? ''}
                    onChange={(e) => setEmpForm({ ...empForm, notes: e.target.value })}
                  />
                </Field>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Системна роль">
                  <Select value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
                    {roles.map(([k, label]) => (
                      <option key={k} value={k}>
                        {label} ({k})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="PIN-код швидкого доступу">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <Input
                        type={showPin ? 'text' : 'password'}
                        value={empForm.pinCode ?? ''}
                        onChange={(e) => setEmpForm({ ...empForm, pinCode: e.target.value.slice(0, 32) })}
                        placeholder="4–8 символів"
                        className="pl-9 pr-9 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showPin ? 'Сховати PIN' : 'Показати PIN'}
                      >
                        {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEmpForm({ ...empForm, pinCode: generatePinCode() });
                        setShowPin(true);
                      }}
                      title="Згенерувати новий PIN"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </Field>
              </div>

              <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={accessActive}
                  onChange={(e) => setAccessActive(e.target.checked)}
                  className="rounded accent-indigo-500"
                />
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Доступ до системи активний
                </span>
              </label>

              {/* Password / Google Auth explanation */}
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Пароль облікового запису</div>
                  <p className="mt-0.5 opacity-90">
                    Вхід до системи працює через Google (Firebase Authentication), тому паролі не зберігаються у базі даних і не можуть змінюватися тут вручну. Щоб змінити пароль, користувач має оновити його у своєму акаунті Google.
                  </p>
                </div>
              </div>

              {/* Allowed locations */}
              <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Доступні локації
                  </span>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowedLocationsRaw.trim() === '*'}
                      onChange={(e) => setAllowedLocationsRaw(e.target.checked ? '*' : '')}
                      className="rounded accent-indigo-500"
                    />
                    Усі локації (*)
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeLocations.map((loc) => {
                    const checked = selectedLocations.includes(loc.id);
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => toggleCsvItem(allowedLocationsRaw, allLocationIds, loc.id, setAllowedLocationsRaw)}
                        className={cn(
                          'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                          checked
                            ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        )}
                      >
                        {loc.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Allowed modules */}
              <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Дозволені модулі (обмежує роль)
                  </span>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowedModulesRaw.trim() === '*'}
                      onChange={(e) => setAllowedModulesRaw(e.target.checked ? '*' : '')}
                      className="rounded accent-indigo-500"
                    />
                    Усі модулі за роллю (*)
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MATRIX_MODULES.map((mod) => {
                    const checked = selectedModules.includes(mod.key);
                    return (
                      <button
                        key={mod.key}
                        type="button"
                        onClick={() => toggleCsvItem(allowedModulesRaw, allModuleKeys, mod.key, setAllowedModulesRaw)}
                        className={cn(
                          'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                          checked
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        )}
                      >
                        {mod.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              <Save className="h-4 w-4" />
              {editingEmp ? 'Зберегти всі зміни' : 'Створити користувача'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити користувача?"
        message={
          deleteTarget
            ? `Користувача «${formatShortName(deleteTarget.fullName)}» та його роль доступу буде видалено без можливості відновлення. Копія збережеться в журналі змін.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteUser}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ---------- Tab 2: Locations CRUD ---------- */
function LocationsTab({
  db,
  sessionEmail,
  upsertRecord,
  deleteRecord,
  pushToast,
}: {
  db: ReturnType<typeof useApp>['db'];
  sessionEmail: string;
  upsertRecord: ReturnType<typeof useApp>['upsertRecord'];
  deleteRecord: ReturnType<typeof useApp>['deleteRecord'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LocationItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocationItem | null>(null);
  const [form, setForm] = useState<Partial<LocationItem>>({});

  const locationTypeOptions = useMemo(
    () => getLocationTypeDefinitions(db.Dictionaries),
    [db.Dictionaries]
  );

  const openCreate = () => {
    setEditing(null);
    const firstActiveType = locationTypeOptions.find((t) => t.isActive)?.key ?? locationTypeOptions[0]?.key ?? 'workshop';
    setForm({
      code: '',
      name: '',
      type: firstActiveType,
      status: 'active',
      address: '',
      description: '',
      managerId: db.Employees[0]?.id ?? '',
      allowedActionIds: '*',
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const defaultType = locationTypeOptions.find((t) => t.isActive)?.key ?? locationTypeOptions[0]?.key ?? 'workshop';
    const record: LocationItem = editing
      ? { ...editing, ...(form as LocationItem) }
      : {
          id: uid('loc'),
          code: form.code ?? '',
          name: form.name ?? '',
          type: (form.type as LocationType) || defaultType,
          status: (form.status as LocationStatus) ?? 'active',
          address: form.address ?? '',
          description: form.description ?? '',
          managerId: form.managerId ?? '',
          allowedActionIds: form.allowedActionIds ?? '*',
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };
    const res = upsertRecord('Locations', record);
    if (res.ok) {
      pushToast('success', editing ? 'Локацію оновлено' : 'Локацію створено');
      setModalOpen(false);
    }
  };

  const confirmDeleteLocation = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('Locations', deleteTarget.id);
    if (res.ok) {
      pushToast('success', `Локацію «${deleteTarget.name}» видалено`);
    }
    setDeleteTarget(null);
  };

  const selectTypeOptions = useMemo(() => {
    const active = locationTypeOptions.filter((t) => t.isActive);
    const currentKey = form.type;
    if (currentKey && !active.some((t) => t.key === currentKey)) {
      const existing = locationTypeOptions.find((t) => t.key === currentKey);
      return [
        ...active,
        existing ?? {
          key: currentKey,
          label: getLocationTypeLabel(currentKey, db.Dictionaries),
          color: 'slate',
          cls: ACTION_COLOR_STYLES.slate,
          isActive: false,
        },
      ];
    }
    return active.length > 0 ? active : locationTypeOptions;
  }, [locationTypeOptions, form.type, db.Dictionaries]);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="primary" size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Додати локацію
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Назва</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Тип об'єкта</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Адреса</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 text-right font-medium">Правка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {db.Locations.filter((l) => !l.isArchived).map((loc) => {
                const typeOpt = locationTypeOptions.find((t) => t.key === loc.type);
                return (
                  <tr key={loc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                    <td className="px-3 py-2 sm:px-4 sm:py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{loc.name}</div>
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                          typeOpt?.cls ?? ACTION_COLOR_STYLES.slate
                        )}
                      >
                        {typeOpt?.label ?? getLocationTypeLabel(loc.type, db.Dictionaries)}
                      </span>
                    </td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-600 dark:text-slate-400 max-w-xs truncate">{loc.address || '—'}</td>
                    <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditing(loc);
                            setForm({ ...loc });
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(loc)}
                          title="Видалити локацію"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Редагувати локацію' : 'Нова локація'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Field label="Назва" required>
                <Input value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </Field>
            </div>
            <Field label="Тип об'єкта">
              <Select value={form.type ?? ''} onChange={(e) => setForm({ ...form, type: e.target.value as LocationType })}>
                {selectTypeOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}{!opt.isActive ? ' (прихований)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Відповідальний керівник">
              <Select value={form.managerId ?? ''} onChange={(e) => setForm({ ...form, managerId: e.target.value })}>
                {db.Employees.filter((e) => !e.isArchived).map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatShortName(e.fullName)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Адреса">
                <Input value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Примітки">
                <Textarea rows={2} value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </Field>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Зберегти
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити локацію?"
        message={
          deleteTarget
            ? `Локацію «${deleteTarget.name}» буде видалено зі списку. Історія попередніх відміток збережеться в журналі змін.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteLocation}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ---------- Tab 2b: Location / Object Types CRUD ---------- */
const LOCATION_TYPE_COLOR_LABELS: Record<string, string> = {
  indigo: 'Індиго',
  emerald: 'Смарагдовий',
  amber: 'Бурштиновий',
  sky: 'Блакитний',
  rose: 'Рожевий',
  teal: 'Бірюзовий',
  slate: 'Сірий',
};

function LocationTypesTab({
  db,
  sessionEmail,
  upsertRecord,
  batchUpsertRecords,
  deleteRecord,
  pushToast,
}: {
  db: ReturnType<typeof useApp>['db'];
  sessionEmail: string;
  upsertRecord: ReturnType<typeof useApp>['upsertRecord'];
  batchUpsertRecords: ReturnType<typeof useApp>['batchUpsertRecords'];
  deleteRecord: ReturnType<typeof useApp>['deleteRecord'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DictionaryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DictionaryItem | null>(null);
  const [label, setLabel] = useState('');
  const [key, setKey] = useState('');
  const [color, setColor] = useState('indigo');
  const [sortOrder, setSortOrder] = useState(1);

  const items = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'locationType').sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries]
  );

  const usageCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const loc of db.Locations) {
      if (loc.isArchived) continue;
      map.set(loc.type, (map.get(loc.type) ?? 0) + 1);
    }
    return map;
  }, [db.Locations]);

  const openCreate = () => {
    setEditing(null);
    setLabel('');
    setKey('');
    setColor('indigo');
    setSortOrder(items.length + 1);
    setModalOpen(true);
  };

  const openEdit = (item: DictionaryItem) => {
    setEditing(item);
    setLabel(item.label);
    setKey(item.key);
    setColor(item.color || 'indigo');
    setSortOrder(item.sortOrder);
    setModalOpen(true);
  };

  const handleLoadDefaults = () => {
    const now = nowIso();
    const records: DictionaryItem[] = DEFAULT_LOCATION_TYPES.map((def) => ({
      id: def.id,
      dictType: 'locationType',
      key: def.key,
      label: def.label,
      color: def.color,
      sortOrder: def.sortOrder,
      isActive: true,
      version: 1,
      updatedAt: now,
      updatedBy: sessionEmail,
      isArchived: false,
    }));
    const res = batchUpsertRecords('Dictionaries', records);
    if (res.ok) {
      pushToast('success', "Базові типи об'єкта додано до бази даних");
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLabel = label.trim();
    if (!trimmedLabel) return;
    const rawKey = key
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const finalKey = editing ? (rawKey || editing.key) : (rawKey || uid('type'));
    const duplicate = items.find((item) => item.key === finalKey && item.id !== editing?.id);
    if (duplicate) {
      pushToast('warning', `Тип із ключем «${finalKey}» уже існує`);
      return;
    }

    const record: DictionaryItem = editing
      ? {
          ...editing,
          label: trimmedLabel,
          key: finalKey,
          color,
          sortOrder: Number.isFinite(sortOrder) ? Math.max(0, Math.floor(sortOrder)) : editing.sortOrder,
        }
      : {
          id: uid('loct'),
          dictType: 'locationType',
          key: finalKey,
          label: trimmedLabel,
          color,
          sortOrder: Number.isFinite(sortOrder) ? Math.max(0, Math.floor(sortOrder)) : items.length + 1,
          isActive: true,
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };

    const res = upsertRecord('Dictionaries', record);
    if (res.ok) {
      pushToast('success', editing ? "Тип об'єкта оновлено" : "Тип об'єкта додано");
      setModalOpen(false);
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('Dictionaries', deleteTarget.id);
    if (res.ok) {
      pushToast('success', `Тип об'єкта «${deleteTarget.label}» видалено`);
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Типи об'єкта</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Список типів, які доступні під час створення та редагування локацій
          </p>
        </div>
        <div className="flex items-center gap-2">
          {items.length === 0 && (
            <Button variant="secondary" size="sm" onClick={handleLoadDefaults}>
              <Sparkles className="h-4 w-4" />
              Завантажити базові типи
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Додати тип
          </Button>
        </div>
      </div>

      {items.length === 0 ? (
        <Card className="p-6 text-center space-y-3">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            У базі даних ще немає власних типів об'єкта
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Зараз використовуються стандартні типи (Цех, Склад, Офіс, Виїзна група, Дистанційно). Натисніть «Завантажити базові типи», щоб редагувати їх або додайте власні.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {DEFAULT_LOCATION_TYPES.map((def) => (
              <span
                key={def.key}
                className={cn(
                  'inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium',
                  ACTION_COLOR_STYLES[def.color] ?? ACTION_COLOR_STYLES.slate
                )}
              >
                {def.label}
              </span>
            ))}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Назва</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Колір</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Порядок</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Локацій</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Статус</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 text-right font-medium">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {items.map((item) => {
                  const count = usageCount.get(item.key) ?? 0;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                      <td className="px-3 py-2 sm:px-4 sm:py-3 font-medium text-slate-900 dark:text-slate-100">{item.label}</td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                            ACTION_COLOR_STYLES[item.color] ?? ACTION_COLOR_STYLES.slate
                          )}
                        >
                          {LOCATION_TYPE_COLOR_LABELS[item.color] ?? item.color}
                        </span>
                      </td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3 tabular-nums text-xs text-slate-600 dark:text-slate-400">{item.sortOrder}</td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3 tabular-nums text-xs text-slate-600 dark:text-slate-300">{count}</td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        <StatusTag tone={item.isActive ? 'emerald' : 'slate'}>
                          {item.isActive ? 'Активний' : 'Прихований'}
                        </StatusTag>
                      </td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(item)} title="Редагувати">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const res = upsertRecord('Dictionaries', { ...item, isActive: !item.isActive });
                              if (res.ok) {
                                pushToast('success', item.isActive ? 'Тип приховано зі списку вибору' : 'Тип активовано');
                              }
                            }}
                            title={item.isActive ? 'Приховати' : 'Показати'}
                          >
                            {item.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(item)} title="Видалити">
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Редагувати «${editing.label}»` : "Новий тип об'єкта"}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Назва" required>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Наприклад: Ангар"
              required
            />
          </Field>
          <Field label="Ключ (латиниця)" hint="Залиште порожнім для автоматичної генерації">
            <Input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="hangar"
              disabled={Boolean(editing)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Колір">
              <Select value={color} onChange={(e) => setColor(e.target.value)}>
                {Object.entries(LOCATION_TYPE_COLOR_LABELS).map(([cKey, cLabel]) => (
                  <option key={cKey} value={cKey}>
                    {cLabel}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Порядок">
              <Input
                type="number"
                min={0}
                max={10000}
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              {editing ? 'Зберегти' : 'Додати'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити тип об'єкта?"
        message={
          deleteTarget
            ? (usageCount.get(deleteTarget.key) ?? 0) > 0
              ? `Тип «${deleteTarget.label}» використовується у ${usageCount.get(deleteTarget.key)} локаціях. Після видалення на цих локаціях відображатиметься його ключ («${deleteTarget.key}»). Продовжити?`
              : `Тип об'єкта «${deleteTarget.label}» буде видалено зі списку.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ---------- Tab 3: Actions CRUD ---------- */
function ActionsTab({
  db,
  sessionEmail,
  upsertRecord,
  deleteRecord,
  pushToast,
}: {
  db: ReturnType<typeof useApp>['db'];
  sessionEmail: string;
  upsertRecord: ReturnType<typeof useApp>['upsertRecord'];
  deleteRecord: ReturnType<typeof useApp>['deleteRecord'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ActionItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ActionItem | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('emerald');
  const [requiresComment, setRequiresComment] = useState(false);
  const [notes, setNotes] = useState('');

  const actions = useMemo(() => db.Actions.filter((a) => !a.isArchived), [db.Actions]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setColor('emerald');
    setRequiresComment(false);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (item: ActionItem) => {
    setEditing(item);
    setName(item.name);
    setColor(item.color || 'emerald');
    setRequiresComment(Boolean(item.requiresComment));
    setNotes(item.notes ?? '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const record: ActionItem = editing
      ? {
          ...editing,
          name: trimmed,
          color,
          requiresComment,
          notes,
        }
      : {
          id: uid('act'),
          code: '',
          name: trimmed,
          category: '',
          color,
          requiresComment,
          isActive: true,
          notes,
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };

    const res = upsertRecord('Actions', record);
    if (res.ok) {
      pushToast('success', editing ? 'Дію оновлено' : 'Дію додано');
      setModalOpen(false);
    }
  };

  const handleArchive = () => {
    if (!archiveTarget) return;
    const res = deleteRecord('Actions', archiveTarget.id);
    if (res.ok) {
      pushToast('success', `Дію «${archiveTarget.name}» видалено`);
    }
    setArchiveTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Налаштування дій та видів робіт, їхніх назв, кольорів і тривалості за замовчуванням для розділу «Графік».
        </p>
        <Button variant="primary" size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Додати дію
        </Button>
      </div>

      {actions.length === 0 ? (
        <EmptyState
          title="Немає налаштованих дій"
          description="Додайте першу дію або вид робіт, щоб використовувати її у графіку."
          action={
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Додати дію
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-4">
          {actions.map((act) => (
            <Card key={act.id} className="p-3 sm:p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold',
                      ACTION_COLOR_STYLES[act.color] ?? ACTION_COLOR_STYLES.slate
                    )}
                  >
                    {act.name}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {act.requiresComment ? "Коментар обов'язковий" : "Коментар необов'язковий"}
                </p>
                {act.notes && <p className="text-xs text-slate-600 dark:text-slate-300">{act.notes}</p>}
              </div>
              <div className="flex items-center justify-end gap-1 border-t border-slate-100 dark:border-slate-800 pt-2">
                <Button variant="ghost" size="sm" onClick={() => openEdit(act)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Змінити
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  onClick={() => setArchiveTarget(act)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Видалити
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Редагувати дію' : 'Нова дія'}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Назва дії" required>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Наприклад: Збирання вузлів"
              required
            />
          </Field>
          <Field label="Колір">
            <Select value={color} onChange={(e) => setColor(e.target.value)}>
              {Object.keys(ACTION_COLOR_STYLES).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={requiresComment}
              onChange={(e) => setRequiresComment(e.target.checked)}
              className="rounded accent-indigo-500"
            />
            Вимагати коментар під час відмітки
          </label>
          <Field label="Опис">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">Попередній перегляд комірки:</div>
            <div
              className={cn(
                'inline-flex flex-col items-center rounded-md border px-3 py-1.5 text-center tabular-nums',
                ACTION_COLOR_STYLES[color] ?? ACTION_COLOR_STYLES.slate
              )}
            >
              <span className="text-[11px] font-semibold leading-tight">{name.trim() || 'Назва дії'}</span>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Зберегти
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Видалити дію?"
        message={
          archiveTarget
            ? `Дію «${archiveTarget.name}» буде видалено зі списку вибору. Уже збережені записи у табелі залишаться.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={handleArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}

/* ---------- Tab 4: Dynamic RBAC Matrix ---------- */
const PERMISSION_FLAGS: Array<{
  key: 'canView' | 'canCreate' | 'canEdit' | 'canArchive' | 'canExport' | 'canManage';
  short: string;
  label: string;
}> = [
  { key: 'canView', short: 'П', label: 'Перегляд' },
  { key: 'canCreate', short: 'С', label: 'Створення' },
  { key: 'canEdit', short: 'З', label: 'Зміна' },
  { key: 'canArchive', short: 'В', label: 'Видалення' },
  { key: 'canManage', short: 'К', label: 'Керування' },
];

const MODULE_GROUPS = ['Основні', 'Персонал та графік', 'Локації та роботи', 'Адміністрування'];

function PermissionMatrixTab({
  permissions,
  sessionEmail,
  currentRoleKey,
  batchUpsertRecords,
  batchDeleteRecords,
  pushToast,
}: {
  permissions: RolePermission[];
  sessionEmail: string;
  currentRoleKey: string;
  batchUpsertRecords: ReturnType<typeof useApp>['batchUpsertRecords'];
  batchDeleteRecords: ReturnType<typeof useApp>['batchDeleteRecords'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const [draft, setDraft] = useState<RolePermission[]>(() => permissions.map((p) => ({ ...p })));
  const [dirty, setDirty] = useState(false);
  const [modSearch, setModSearch] = useState('');
  const [newRoleKey, setNewRoleKey] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [cloneFromKey, setCloneFromKey] = useState('');
  const [addingRole, setAddingRole] = useState(false);
  const [renamingRole, setRenamingRole] = useState<{ key: string; name: string } | null>(null);
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<{ key: string; name: string } | null>(null);
  const [confirmDefaults, setConfirmDefaults] = useState(false);

  // Sync incoming Firestore updates whenever user doesn't have unsaved local edits
  useEffect(() => {
    if (!dirty) {
      setDraft(permissions.map((p) => ({ ...p })));
    }
  }, [permissions, dirty]);

  const roles = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of draft) {
      if (!p.isArchived) map.set(p.roleKey, p.roleName);
    }
    return Array.from(map.entries());
  }, [draft]);

  const filteredModules = useMemo(() => {
    const q = modSearch.trim().toLowerCase();
    return MATRIX_MODULES.filter(
      (m) => !q || m.label.toLowerCase().includes(q) || m.key.toLowerCase().includes(q) || m.group.toLowerCase().includes(q)
    );
  }, [modSearch]);

  const getCell = (roleKey: string, moduleKey: ModuleKey) =>
    draft.find((p) => p.roleKey === roleKey && p.moduleKey === moduleKey);

  const toggleFlag = (
    roleKey: string,
    roleName: string,
    moduleKey: ModuleKey,
    field: 'canView' | 'canCreate' | 'canEdit' | 'canArchive' | 'canExport' | 'canManage'
  ) => {
    setDirty(true);
    setDraft((prev) => {
      const idx = prev.findIndex((p) => p.roleKey === roleKey && p.moduleKey === moduleKey);
      if (idx === -1) {
        return [
          ...prev,
          {
            id: `rp-${roleKey}-${moduleKey}`,
            roleKey,
            roleName,
            moduleKey,
            scope: 'own',
            canView: false,
            canCreate: false,
            canEdit: false,
            canArchive: false,
            canExport: false,
            canManage: false,
            [field]: true,
            version: 1,
            updatedAt: nowIso(),
            updatedBy: sessionEmail,
            isArchived: false,
          },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: !next[idx][field] };
      return next;
    });
  };

  const changeScope = (roleKey: string, roleName: string, moduleKey: ModuleKey, scope: PermissionScope) => {
    setDirty(true);
    setDraft((prev) => {
      const idx = prev.findIndex((p) => p.roleKey === roleKey && p.moduleKey === moduleKey);
      if (idx === -1) {
        return [
          ...prev,
          {
            id: `rp-${roleKey}-${moduleKey}`,
            roleKey,
            roleName,
            moduleKey,
            scope,
            canView: false,
            canCreate: false,
            canEdit: false,
            canArchive: false,
            canExport: false,
            canManage: false,
            version: 1,
            updatedAt: nowIso(),
            updatedBy: sessionEmail,
            isArchived: false,
          },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], scope };
      return next;
    });
  };

  const applyRolePreset = (roleKey: string, roleName: string, mode: 'all' | 'readonly' | 'none') => {
    setDirty(true);
    setDraft((prev) => {
      const map = new Map(prev.map((p) => [`${p.roleKey}__${p.moduleKey}`, p]));
      for (const m of MATRIX_MODULES) {
        const k = `${roleKey}__${m.key}`;
        const existing = map.get(k);
        const vals =
          mode === 'all'
            ? { scope: 'all' as PermissionScope, canView: true, canCreate: true, canEdit: true, canArchive: true, canExport: true, canManage: true }
            : mode === 'readonly'
              ? { scope: 'all' as PermissionScope, canView: true, canCreate: false, canEdit: false, canArchive: false, canExport: true, canManage: false }
              : { scope: 'own' as PermissionScope, canView: false, canCreate: false, canEdit: false, canArchive: false, canExport: false, canManage: false };
        map.set(k, {
          id: existing?.id ?? `rp-${roleKey}-${m.key}`,
          roleKey,
          roleName,
          moduleKey: m.key,
          ...vals,
          version: existing?.version ?? 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        });
      }
      return Array.from(map.values());
    });
  };

  const handleAddRole = (e: React.FormEvent) => {
    e.preventDefault();
    const key = newRoleKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const name = newRoleName.trim();
    if (!key || !name) return;
    if (roles.some(([k]) => k === key)) {
      pushToast('warning', 'Така роль уже існує');
      return;
    }
    const created: RolePermission[] = MATRIX_MODULES.map((m) => {
      const src = cloneFromKey ? getCell(cloneFromKey, m.key) : undefined;
      return {
        id: `rp-${key}-${m.key}`,
        roleKey: key,
        roleName: name,
        moduleKey: m.key,
        scope: src?.scope ?? 'location',
        canView: src?.canView ?? (m.key === 'Dashboard' || m.key === 'DailyLogs' || m.key === 'Employees'),
        canCreate: src?.canCreate ?? false,
        canEdit: src?.canEdit ?? false,
        canArchive: src?.canArchive ?? false,
        canExport: src?.canExport ?? false,
        canManage: src?.canManage ?? false,
        version: 1,
        updatedAt: nowIso(),
        updatedBy: sessionEmail,
        isArchived: false,
      };
    });
    setDraft((prev) => [...prev, ...created]);
    setDirty(true);
    setNewRoleKey('');
    setNewRoleName('');
    setCloneFromKey('');
    setAddingRole(false);
    pushToast('info', `Роль «${name}» додано — натисніть «Зберегти зміни»`);
  };

  const handleRenameRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingRole) return;
    const trimmed = renamingRole.name.trim();
    if (!trimmed) return;
    setDirty(true);
    setDraft((prev) =>
      prev.map((p) => (p.roleKey === renamingRole.key ? { ...p, roleName: trimmed } : p))
    );
    setRenamingRole(null);
  };

  const handleLoadStandardMatrix = () => {
    const standard = buildRolePermissions();
    const res = batchUpsertRecords('RolePermissions', standard);
    if (res.ok) {
      setDraft(standard);
      setDirty(false);
      pushToast('success', `Стандартну матрицю прав застосовано (${res.count} записів)`);
    }
    setConfirmDefaults(false);
  };

  const handleSaveMatrix = () => {
    const res = batchUpsertRecords('RolePermissions', draft);
    if (res.ok) {
      setDirty(false);
      pushToast('success', `Матрицю прав збережено (${res.count} записів)`);
    }
  };

  const handleDiscard = () => {
    setDraft(permissions.map((p) => ({ ...p })));
    setDirty(false);
    pushToast('info', 'Незбережені зміни скасовано');
  };

  const confirmDeleteRole = () => {
    if (!deleteRoleTarget) return;
    const { key, name } = deleteRoleTarget;
    if (key === 'admin' || key === currentRoleKey) {
      pushToast('warning', 'Не можна видалити цю роль');
      setDeleteRoleTarget(null);
      return;
    }
    const existingIds = permissions.filter((p) => p.roleKey === key).map((p) => p.id);
    if (existingIds.length > 0) {
      batchDeleteRecords('RolePermissions', existingIds);
    }
    setDraft((prev) => prev.filter((p) => p.roleKey !== key));
    pushToast('success', `Роль «${name}» видалено`);
    setDeleteRoleTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={modSearch}
              onChange={(e) => setModSearch(e.target.value)}
              placeholder="Пошук модуля..."
              className="pl-9"
            />
          </div>
          {dirty && <StatusTag tone="amber">Є незбережені зміни</StatusTag>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirmDefaults(true)}>
            <Shield className="h-4 w-4" />
            Стандартні ролі
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setAddingRole(true)}>
            <Plus className="h-4 w-4" />
            Нова роль
          </Button>
          {dirty && (
            <Button variant="ghost" size="sm" onClick={handleDiscard}>
              Скасувати
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={handleSaveMatrix}>
            <Save className="h-4 w-4" />
            Зберегти зміни
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        {PERMISSION_FLAGS.map((f) => (
          <span key={f.key}>
            <strong className="font-mono text-slate-700 dark:text-slate-200">{f.short}</strong> — {f.label}
          </span>
        ))}
      </div>

      {roles.length === 0 ? (
        <EmptyState
          title="Матриця прав ще не заповнена"
          description="Застосуйте стандартні ролі (Адміністратор, Керівник, HR-фахівець, Співробітник, Аудитор) або створіть власну роль."
          action={
            <Button variant="primary" size="sm" onClick={handleLoadStandardMatrix}>
              <Shield className="h-4 w-4" />
              Заповнити стандартні ролі
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="sticky left-0 z-10 min-w-[210px] bg-slate-50 dark:bg-slate-800 px-3 py-2 sm:px-4 sm:py-3 font-semibold border-r border-slate-200 dark:border-slate-700">
                    Модуль / Сутність
                  </th>
                  {roles.map(([rk, rName]) => {
                    const canDeleteRole = rk !== 'admin' && rk !== currentRoleKey;
                    return (
                      <th key={rk} className="min-w-[235px] px-3 py-3 font-semibold border-r border-slate-200/70 dark:border-slate-800 last:border-r-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-slate-900 dark:text-slate-100">{rName}</div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setRenamingRole({ key: rk, name: rName })}
                              title="Перейменувати роль"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            {canDeleteRole && (
                              <button
                                type="button"
                                onClick={() => setDeleteRoleTarget({ key: rk, name: rName })}
                                title="Видалити роль"
                                className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => applyRolePreset(rk, rName, 'all')}
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                          >
                            Усе
                          </button>
                          <button
                            type="button"
                            onClick={() => applyRolePreset(rk, rName, 'readonly')}
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
                          >
                            Читання
                          </button>
                          <button
                            type="button"
                            onClick={() => applyRolePreset(rk, rName, 'none')}
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                          >
                            Скинути
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {MODULE_GROUPS.map((group) => {
                  const groupMods = filteredModules.filter((m) => m.group === group);
                  if (groupMods.length === 0) return null;
                  return (
                    <React.Fragment key={group}>
                      <tr className="bg-slate-100/70 dark:bg-slate-800/40">
                        <td
                          colSpan={roles.length + 1}
                          className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                        >
                          {group}
                        </td>
                      </tr>
                      {groupMods.map((mod) => (
                        <tr key={mod.key} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                          <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 sm:px-4 sm:py-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{mod.label}</div>
                          </td>
                          {roles.map(([rk, rName]) => {
                            const cell = getCell(rk, mod.key);
                            return (
                              <td
                                key={`${rk}-${mod.key}`}
                                className="px-3 py-2 border-r border-slate-100 dark:border-slate-800/60 last:border-r-0"
                              >
                                <div className="flex flex-wrap items-center gap-1">
                                  {PERMISSION_FLAGS.map((fl) => {
                                    const checked = Boolean(cell?.[fl.key]);
                                    return (
                                      <label
                                        key={fl.key}
                                        title={fl.label}
                                        className={cn(
                                          'inline-flex items-center justify-center min-w-[24px] rounded border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer select-none transition-colors',
                                          checked
                                            ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                            : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 hover:border-slate-300 dark:hover:border-slate-700'
                                        )}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleFlag(rk, rName, mod.key, fl.key)}
                                          className="sr-only"
                                        />
                                        {fl.short}
                                      </label>
                                    );
                                  })}
                                </div>
                                <select
                                  value={cell?.scope ?? 'own'}
                                  onChange={(e) => changeScope(rk, rName, mod.key, e.target.value as PermissionScope)}
                                  className="mt-1.5 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-700 dark:text-slate-300"
                                >
                                  <option value="own">Область: лише свої</option>
                                  <option value="location">Область: за локаціями</option>
                                  <option value="all">Область: усі записи</option>
                                </select>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={addingRole} onClose={() => setAddingRole(false)} title="Додати власну роль" size="sm">
        <form onSubmit={handleAddRole} className="space-y-4">
          <Field label="Ключ ролі (латиниця)" required>
            <Input value={newRoleKey} onChange={(e) => setNewRoleKey(e.target.value)} placeholder="foreman" required />
          </Field>
          <Field label="Назва ролі" required>
            <Input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="Бригадир зміни" required />
          </Field>
          {roles.length > 0 && (
            <Field label="Копіювати права з існуючої ролі">
              <Select value={cloneFromKey} onChange={(e) => setCloneFromKey(e.target.value)}>
                <option value="">Порожній шаблон</option>
                {roles.map(([rk, rName]) => (
                  <option key={rk} value={rk}>
                    {rName} ({rk})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddingRole(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Створити роль
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(renamingRole)}
        onClose={() => setRenamingRole(null)}
        title="Перейменувати роль"
        size="sm"
      >
        <form onSubmit={handleRenameRole} className="space-y-4">
          <Field label="Нова назва ролі" required>
            <Input
              value={renamingRole?.name ?? ''}
              onChange={(e) =>
                setRenamingRole((prev) => (prev ? { ...prev, name: e.target.value } : null))
              }
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRenamingRole(null)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Застосувати
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDefaults}
        title="Застосувати стандартні ролі?"
        message="Буде створено або перезаписано 5 стандартних ролей (Адміністратор, Керівник, HR-фахівець, Співробітник, Аудитор) для всіх 14 модулів системи."
        confirmLabel="Застосувати"
        onConfirm={handleLoadStandardMatrix}
        onCancel={() => setConfirmDefaults(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteRoleTarget)}
        title="Видалити роль?"
        message={
          deleteRoleTarget
            ? `Роль «${deleteRoleTarget.name}» (${deleteRoleTarget.key}) та всі її права доступу буде видалено.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteRole}
        onCancel={() => setDeleteRoleTarget(null)}
      />
    </div>
  );
}

/* ---------- Tab 5: Firestore Database ---------- */
const DB_COLLECTION_LABELS: Array<{ key: keyof ReturnType<typeof useApp>['db']; label: string }> = [
  { key: 'Employees', label: 'Співробітники (Employees)' },
  { key: 'UsersRoles', label: 'Ролі користувачів (UsersRoles)' },
  { key: 'Shifts', label: 'Графік (Shifts)' },
  { key: 'Assets', label: 'Майно (Assets)' },
  { key: 'Vacations', label: 'Відпустки (Vacations)' },
  { key: 'Locations', label: 'Локації (Locations)' },
  { key: 'LocationAssignments', label: 'Призначення (LocationAssignments)' },
  { key: 'Actions', label: 'Дії (Actions)' },
  { key: 'DailyLogs', label: 'Щоденні відмітки (DailyLogs)' },
  { key: 'Dictionaries', label: 'Довідники (Dictionaries)' },
  { key: 'RolePermissions', label: 'Матриця прав (RolePermissions)' },
  { key: 'AuditLog', label: 'Журнал змін (AuditLog)' },
];

function DatabaseTab({
  db,
  firestoreStatus,
  lastLoadedAt,
  dbError,
  hasLocalCacheToMigrate,
  migrating,
  refreshFromDb,
  migrateLocalDataToDb,
  seedInitialDataToDb,
}: {
  db: ReturnType<typeof useApp>['db'];
  firestoreStatus: ReturnType<typeof useApp>['firestoreStatus'];
  lastLoadedAt: ReturnType<typeof useApp>['lastLoadedAt'];
  dbError: ReturnType<typeof useApp>['dbError'];
  hasLocalCacheToMigrate: boolean;
  migrating: boolean;
  refreshFromDb: ReturnType<typeof useApp>['refreshFromDb'];
  migrateLocalDataToDb: ReturnType<typeof useApp>['migrateLocalDataToDb'];
  seedInitialDataToDb: ReturnType<typeof useApp>['seedInitialDataToDb'];
}) {
  const [confirmSeed, setConfirmSeed] = useState(false);

  const statusTone =
    firestoreStatus === 'error'
      ? 'rose'
      : firestoreStatus === 'loading' || firestoreStatus === 'saving'
        ? 'sky'
        : 'emerald';

  const statusLabel =
    firestoreStatus === 'error'
      ? 'Помилка'
      : firestoreStatus === 'saving'
        ? 'Збереження'
        : firestoreStatus === 'loading'
          ? 'Завантаження'
          : 'Підключено';

  const totalDocs = DB_COLLECTION_LABELS.reduce((sum, item) => sum + (db[item.key]?.length ?? 0), 0);

  return (
    <div className="space-y-3 sm:space-y-4">
      <Card className="p-3 space-y-3 sm:p-5 sm:space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/15 p-2.5 text-indigo-600 dark:text-indigo-400">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Серверна база даних (Firebase Firestore)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Синхронізацію з Google Диском і таблицями вимкнено. Усі записи зберігаються напряму у Firestore.
              </p>
            </div>
          </div>
          <StatusTag tone={statusTone}>{statusLabel}</StatusTag>
        </div>

        {dbError && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            {dbError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={firestoreStatus === 'loading' || migrating}
            onClick={() => void refreshFromDb()}
          >
            <RefreshCw className={cn('h-4 w-4', firestoreStatus === 'loading' && 'animate-spin')} />
            Оновити з БД
          </Button>
          {hasLocalCacheToMigrate && (
            <Button
              variant="primary"
              size="sm"
              disabled={migrating}
              onClick={() => void migrateLocalDataToDb()}
            >
              <Upload className="h-4 w-4" />
              {migrating ? 'Перенесення...' : 'Перенести локальні дані в БД'}
            </Button>
          )}
          <Button
            variant={hasLocalCacheToMigrate ? 'secondary' : 'primary'}
            size="sm"
            disabled={migrating}
            onClick={() => setConfirmSeed(true)}
          >
            <Sparkles className="h-4 w-4" />
            Заповнити стартовими даними
          </Button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          Усього документів: <strong className="tabular-nums text-slate-900 dark:text-slate-100">{totalDocs}</strong>
          {lastLoadedAt ? ` · Останнє оновлення: ${formatDateTimeRu(lastLoadedAt)}` : ''}
        </div>
      </Card>

      <Card className="p-3 space-y-2.5 sm:p-5 sm:space-y-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Колекції у базі даних</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {DB_COLLECTION_LABELS.map((col) => (
            <div
              key={col.key}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5"
            >
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">{col.label}</span>
              <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {db[col.key]?.length ?? 0}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmSeed}
        title="Заповнити базу стартовими даними?"
        message="У Firestore буде записано стартовий набір записів (співробітники, локації, дії, довідники, права доступу, графік, майно та відпустки). Існуючі записи з такими самими ID буде перезаписано."
        confirmLabel="Заповнити"
        danger
        onConfirm={() => {
          setConfirmSeed(false);
          void seedInitialDataToDb();
        }}
        onCancel={() => setConfirmSeed(false)}
      />
    </div>
  );
}


