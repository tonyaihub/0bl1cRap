import React, { useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Save,
  AlertTriangle,
  WifiOff,
  RotateCcw,
  Trash2,
  Pencil,
  Eye,
  EyeOff,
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
import { Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Select, StatusTag, Textarea } from '../../core/ui';
import { GoogleDrivePanel } from '../../components/GoogleDrivePanel';
import { ACTION_COLOR_STYLES, cn, formatDateTimeRu, formatShortName, nowIso, parseCsvIds, uid } from '../../core/utils';

const MATRIX_MODULES: Array<{ key: ModuleKey; label: string }> = [
  { key: 'Employees', label: 'Персонал (Employees)' },
  { key: 'DailyLogs', label: 'Відмітки (DailyLogs)' },
  { key: 'Locations', label: 'Локації (Locations)' },
  { key: 'LocationAssignments', label: 'Призначення (LocationAssignments)' },
  { key: 'Actions', label: 'Дії (Actions)' },
  { key: 'Shifts', label: 'Графік (Shifts)' },
  { key: 'Assets', label: 'Майно (Assets)' },
  { key: 'Vacations', label: 'Відпустки (Vacations)' },
  { key: 'AuditLog', label: 'Журнал (AuditLog)' },
  { key: 'AdminPanel', label: 'Адмін-панель (AdminPanel)' },
];

export function AdminView() {
  const {
    db,
    settings,
    syncState,
    outbox,
    can,
    session,
    upsertRecord,
    batchUpsertRecords,
    deleteRecord,
    batchDeleteRecords,
    updateSettings,
    syncNow,
    simulateConflict,
    simulateRateLimit,
    resetDemoData,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<'users' | 'locations' | 'actions' | 'dictionaries' | 'matrix' | 'sync'>('users');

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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Адмін-панель</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Керування користувачами, локаціями, видами робіт, довідниками, динамічною матрицею прав та синхронізацією
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1">
        {(
          [
            ['users', 'Співробітники та ролі'],
            ['locations', 'Локації'],
            ['actions', 'Дії / Види робіт'],
            ['dictionaries', 'Довідники'],
            ['matrix', 'Матриця прав'],
            ['sync', 'Синхронізація та сховище'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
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
      {tab === 'locations' && (
        <LocationsTab
          db={db}
          sessionEmail={session.email}
          upsertRecord={upsertRecord}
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
      {tab === 'sync' && (
        <SyncSettingsTab
          settings={settings}
          syncState={syncState}
          outbox={outbox}
          updateSettings={updateSettings}
          syncNow={syncNow}
          simulateConflict={simulateConflict}
          simulateRateLimit={simulateRateLimit}
          resetDemoData={resetDemoData}
          pushToast={pushToast}
        />
      )}
    </div>
  );
}

const DICT_LABELS: Record<DictType, string> = {
  department: 'Відділи',
  roleTitle: 'Посади',
  tag: 'Теги співробітників',
  assetCategory: 'Категорії майна',
  vacationType: 'Типи відпусток',
  actionCategory: 'Категорії дій',
  shiftType: 'Типи зайнятості',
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
}: {
  db: ReturnType<typeof useApp>['db'];
  perm: ReturnType<ReturnType<typeof useApp>['can']>;
  sessionEmail: string;
  upsertRecord: ReturnType<typeof useApp>['upsertRecord'];
  deleteRecord: ReturnType<typeof useApp>['deleteRecord'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const [dictType, setDictType] = useState<DictType>('department');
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
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(Object.entries(DICT_LABELS) as Array<[DictType, string]>).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDictType(k)}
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
                <th className="px-4 py-2.5 font-medium">Назва</th>
                <th className="px-4 py-2.5 font-medium">Ключ</th>
                {dictType === 'assetCategory' && (
                  <th className="px-4 py-2.5 font-medium">Обсяг / од. вим.</th>
                )}
                <th className="px-4 py-2.5 font-medium">Статус</th>
                {(perm.canEdit || perm.canArchive) && <th className="px-4 py-2.5 text-right font-medium">Дії</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{item.label}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{item.key}</td>
                  {dictType === 'assetCategory' && (
                    <td className="px-4 py-2.5">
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
                  <td className="px-4 py-2.5">
                    <StatusTag tone={item.isActive ? 'emerald' : 'slate'}>{item.isActive ? 'Активний' : 'Прихований'}</StatusTag>
                  </td>
                  {(perm.canEdit || perm.canArchive) && (
                    <td className="px-4 py-2.5 text-right">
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
              ))}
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
  const { openEmployeeModal } = useApp();
  const [search, setSearch] = useState('');
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [roleKey, setRoleKey] = useState('employee');
  const [email, setEmail] = useState('');

  const roles = useMemo(() => {
    const map = new Map<string, string>();
    for (const rp of db.RolePermissions) {
      if (!rp.isArchived) map.set(rp.roleKey, rp.roleName);
    }
    return Array.from(map.entries());
  }, [db.RolePermissions]);

  const employees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.Employees.filter((e) => !e.isArchived).filter(
      (e) =>
        !q ||
        e.fullName.toLowerCase().includes(q) ||
        (e.rank ?? '').toLowerCase().includes(q) ||
        (e.callsign ?? '').toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q)
    );
  }, [db.Employees, search]);

  const openEditor = (emp: Employee) => {
    const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === emp.id);
    setEditingEmp(emp);
    setRoleKey(ur?.systemRole ?? 'employee');
    setEmail(emp.email);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;

    upsertRecord('Employees', {
      ...editingEmp,
      email,
    });

    const existingUr = db.UsersRoles.find((u) => u.employeeId === editingEmp.id);
    const urRecord: UserRole = existingUr
      ? {
          ...existingUr,
          email: email || existingUr.email || `${editingEmp.id}@sy5.com`,
          systemRole: roleKey,
          isActive: true,
        }
      : {
          id: uid('ur'),
          employeeId: editingEmp.id,
          email: email || `${editingEmp.id}@sy5.com`,
          systemRole: roleKey,
          allowedModules: '*',
          allowedLocationIds: '*',
          isActive: true,
          version: 1,
          updatedAt: nowIso(),
          updatedBy: sessionEmail,
          isArchived: false,
        };
    upsertRecord('UsersRoles', urRecord);
    pushToast('success', `Права та доступ для ${editingEmp.fullName} оновлено`);
    setEditingEmp(null);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук співробітника..."
          className="max-w-xs"
        />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Співробітник</th>
                <th className="px-4 py-3 font-medium">Email / Логін</th>
                <th className="px-4 py-3 font-medium">Роль</th>
                <th className="px-4 py-3 text-right font-medium">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {employees.map((emp) => {
                const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === emp.id);
                const roleLabel = roles.find(([k]) => k === (ur?.systemRole ?? 'employee'))?.[1] ?? 'Співробітник';
                return (
                  <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(emp.id)}
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left"
                      >
                        {formatShortName(emp.fullName)}
                      </button>
                      {(emp.rank || emp.callsign) && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {[emp.rank, emp.callsign].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{emp.email || '—'}</td>
                    <td className="px-4 py-3">
                      <StatusTag tone={ur?.systemRole === 'admin' ? 'indigo' : ur?.systemRole === 'manager' ? 'emerald' : 'slate'}>
                        {roleLabel}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEditor(emp)}>
                          <Pencil className="h-3.5 w-3.5" />
                          Налаштувати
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

      <Modal open={Boolean(editingEmp)} onClose={() => setEditingEmp(null)} title={`Доступ: ${editingEmp?.fullName ?? ''}`}>
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Системна роль">
            <Select value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
              {roles.map(([k, label]) => (
                <option key={k} value={k}>
                  {label} ({k})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Email для прив'язки">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditingEmp(null)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Зберегти доступ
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

  const openCreate = () => {
    setEditing(null);
    setForm({
      code: '',
      name: '',
      type: 'workshop',
      status: 'active',
      address: '',
      description: '',
      managerId: db.Employees[0]?.id ?? '',
      allowedActionIds: db.Actions.slice(0, 3).map((a) => a.id).join(','),
    });
    setModalOpen(true);
  };

  const toggleAction = (actionId: string) => {
    const cur = parseCsvIds(form.allowedActionIds).filter((x) => x !== '*');
    const next = cur.includes(actionId) ? cur.filter((id) => id !== actionId) : [...cur, actionId];
    setForm({ ...form, allowedActionIds: next.join(',') });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const record: LocationItem = editing
      ? { ...editing, ...(form as LocationItem) }
      : {
          id: uid('loc'),
          code: form.code ?? '',
          name: form.name ?? '',
          type: (form.type as LocationType) ?? 'workshop',
          status: (form.status as LocationStatus) ?? 'active',
          address: form.address ?? '',
          description: form.description ?? '',
          managerId: form.managerId ?? '',
          allowedActionIds: form.allowedActionIds ?? '',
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
                <th className="px-4 py-3 font-medium">Назва</th>
                <th className="px-4 py-3 font-medium">Адреса</th>
                <th className="px-4 py-3 text-right font-medium">Правка</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {db.Locations.filter((l) => !l.isArchived).map((loc) => (
                <tr key={loc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{loc.name}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-xs truncate">{loc.address || '—'}</td>
                  <td className="px-4 py-3 text-right">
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
              ))}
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
              <Select value={form.type ?? 'workshop'} onChange={(e) => setForm({ ...form, type: e.target.value as LocationType })}>
                <option value="workshop">Цех</option>
                <option value="warehouse">Склад</option>
                <option value="office">Офіс</option>
                <option value="field">Виїзна група</option>
                <option value="remote">Дистанційно</option>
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

          <div>
            <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">Дозволені дії на локації</div>
            <div className="flex flex-wrap gap-2">
              {db.Actions.filter((a) => !a.isArchived).map((a) => {
                const selected = parseCsvIds(form.allowedActionIds).includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAction(a.id)}
                    className={cn(
                      'rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                      selected
                        ? ACTION_COLOR_STYLES[a.color] ?? ACTION_COLOR_STYLES.indigo
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    )}
                  >
                    {a.name}
                  </button>
                );
              })}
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
  const [defaultHours, setDefaultHours] = useState<number>(8);
  const [requiresComment, setRequiresComment] = useState(false);
  const [notes, setNotes] = useState('');

  const actions = useMemo(() => db.Actions.filter((a) => !a.isArchived), [db.Actions]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setColor('emerald');
    setDefaultHours(8);
    setRequiresComment(false);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (item: ActionItem) => {
    setEditing(item);
    setName(item.name);
    setColor(item.color || 'emerald');
    setDefaultHours(item.defaultHours ?? 8);
    setRequiresComment(Boolean(item.requiresComment));
    setNotes(item.notes ?? '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const hours = Math.max(0, Math.min(24, Number(defaultHours) || 0));

    const record: ActionItem = editing
      ? {
          ...editing,
          name: trimmed,
          color,
          defaultHours: hours,
          requiresComment,
          notes,
        }
      : {
          id: uid('act'),
          code: '',
          name: trimmed,
          category: '',
          color,
          defaultHours: hours,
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {actions.map((act) => (
            <Card key={act.id} className="p-4 flex flex-col justify-between gap-3">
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
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Тривалість за замовчуванням:{' '}
                  <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                    {act.defaultHours ?? 8} год
                  </strong>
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
          <div className="grid grid-cols-2 gap-3">
            <Field label="Тривалість (год)" required>
              <Input
                type="number"
                min={0}
                max={24}
                step={0.5}
                value={defaultHours}
                onChange={(e) => setDefaultHours(Number(e.target.value))}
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
          </div>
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
              <span className="mt-0.5 text-[11px] opacity-85">{defaultHours || 0} год</span>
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
  const [newRoleKey, setNewRoleKey] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [addingRole, setAddingRole] = useState(false);
  const [deleteRoleTarget, setDeleteRoleTarget] = useState<{ key: string; name: string } | null>(null);

  const roles = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of draft) {
      if (!p.isArchived) map.set(p.roleKey, p.roleName);
    }
    return Array.from(map.entries());
  }, [draft]);

  const getCell = (roleKey: string, moduleKey: ModuleKey) =>
    draft.find((p) => p.roleKey === roleKey && p.moduleKey === moduleKey);

  const toggleFlag = (
    roleKey: string,
    roleName: string,
    moduleKey: ModuleKey,
    field: 'canView' | 'canCreate' | 'canEdit' | 'canArchive' | 'canExport' | 'canManage'
  ) => {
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

  const changeScope = (roleKey: string, moduleKey: ModuleKey, scope: PermissionScope) => {
    setDraft((prev) =>
      prev.map((p) => (p.roleKey === roleKey && p.moduleKey === moduleKey ? { ...p, scope } : p))
    );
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
    const created: RolePermission[] = MATRIX_MODULES.map((m) => ({
      id: `rp-${key}-${m.key}`,
      roleKey: key,
      roleName: name,
      moduleKey: m.key,
      scope: 'location',
      canView: m.key === 'DailyLogs' || m.key === 'Employees',
      canCreate: false,
      canEdit: false,
      canArchive: false,
      canExport: false,
      canManage: false,
      version: 1,
      updatedAt: nowIso(),
      updatedBy: sessionEmail,
      isArchived: false,
    }));
    setDraft((prev) => [...prev, ...created]);
    setNewRoleKey('');
    setNewRoleName('');
    setAddingRole(false);
    pushToast('info', `Роль «${name}» додано — натисніть «Зберегти зміни»`);
  };

  const handleSaveMatrix = () => {
    const res = batchUpsertRecords('RolePermissions', draft);
    if (res.ok) {
      pushToast('success', `Матрицю прав збережено (${res.count} рядків) і записано в AuditLog`);
    }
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

  const flags: Array<{ key: 'canView' | 'canCreate' | 'canEdit' | 'canArchive' | 'canExport' | 'canManage'; short: string; title: string }> = [
    { key: 'canView', short: 'V', title: 'Перегляд' },
    { key: 'canCreate', short: 'C', title: 'Створення' },
    { key: 'canEdit', short: 'E', title: 'Редагування' },
    { key: 'canArchive', short: 'A', title: 'Архівація' },
    { key: 'canExport', short: 'Ex', title: 'Експорт' },
    { key: 'canManage', short: 'M', title: 'Керування' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          V — перегляд · C — створення · E — зміна · A — архівація · Ex — експорт · M — керування
        </p>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setAddingRole(true)}>
            <Plus className="h-4 w-4" />
            Нова роль
          </Button>
          <Button variant="primary" size="sm" onClick={handleSaveMatrix}>
            <Save className="h-4 w-4" />
            Зберегти зміни
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="sticky left-0 z-10 min-w-[200px] bg-slate-50 dark:bg-slate-800 px-4 py-3 font-semibold">
                  Модуль / Сутність
                </th>
                {roles.map(([rk, rName]) => {
                  const canDeleteRole = rk !== 'admin' && rk !== currentRoleKey;
                  return (
                    <th key={rk} className="min-w-[210px] px-3 py-3 font-semibold">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div>{rName}</div>
                          <div className="font-mono text-[10px] text-slate-500">{rk}</div>
                        </div>
                        {canDeleteRole && (
                          <button
                            type="button"
                            onClick={() => setDeleteRoleTarget({ key: rk, name: rName })}
                            title="Видалити роль"
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {MATRIX_MODULES.map((mod) => (
                <tr key={mod.key} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                  <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {mod.label}
                  </td>
                  {roles.map(([rk, rName]) => {
                    const cell = getCell(rk, mod.key);
                    return (
                      <td key={`${rk}-${mod.key}`} className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {flags.map((fl) => {
                            const checked = Boolean(cell?.[fl.key]);
                            return (
                              <label
                                key={fl.key}
                                title={fl.title}
                                className={cn(
                                  'inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-mono cursor-pointer select-none',
                                  checked
                                    ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                                    : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-500'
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
                          onChange={(e) => changeScope(rk, mod.key, e.target.value as PermissionScope)}
                          className="mt-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-700 dark:text-slate-300"
                        >
                          <option value="own">own (свої)</option>
                          <option value="location">location (локація)</option>
                          <option value="all">all (усі)</option>
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={addingRole} onClose={() => setAddingRole(false)} title="Додати власну роль" size="sm">
        <form onSubmit={handleAddRole} className="space-y-4">
          <Field label="Ключ ролі (латиниця)" required>
            <Input value={newRoleKey} onChange={(e) => setNewRoleKey(e.target.value)} placeholder="foreman" required />
          </Field>
          <Field label="Назва ролі" required>
            <Input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="Бригадир зміни" required />
          </Field>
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

/* ---------- Tab 5: Sync & Storage Settings ---------- */
function SyncSettingsTab({
  settings,
  syncState,
  outbox,
  updateSettings,
  syncNow,
  simulateConflict,
  simulateRateLimit,
  resetDemoData,
  pushToast,
}: {
  settings: ReturnType<typeof useApp>['settings'];
  syncState: ReturnType<typeof useApp>['syncState'];
  outbox: ReturnType<typeof useApp>['outbox'];
  updateSettings: ReturnType<typeof useApp>['updateSettings'];
  syncNow: ReturnType<typeof useApp>['syncNow'];
  simulateConflict: ReturnType<typeof useApp>['simulateConflict'];
  simulateRateLimit: ReturnType<typeof useApp>['simulateRateLimit'];
  resetDemoData: ReturnType<typeof useApp>['resetDemoData'];
  pushToast: ReturnType<typeof useApp>['pushToast'];
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-6">
      <GoogleDrivePanel />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Режим адаптера синхронізації</h3>
          <Field label="Джерело даних (SyncAdapter)">
            <Select
              value={settings.syncMode}
              onChange={(e) => {
                updateSettings({ syncMode: e.target.value as 'mock' | 'apps_script' | 'google_drive' });
                pushToast('info', 'Режим синхронізації оновлено');
              }}
            >
              <option value="mock">Mock / Offline Mode (локальний кеш + емуляція мережі)</option>
              <option value="google_drive">Google Drive (хмарна синхронізація JSON)</option>
              <option value="apps_script">Google Apps Script Web App Proxy (HTTPS URL)</option>
            </Select>
          </Field>

          {settings.syncMode === 'apps_script' && (
            <Field label="Apps Script Web App URL" hint="Розгорнутий вами HTTPS URL скрипта для читання/запису таблиці">
              <Input
                type="url"
                value={settings.appsScriptUrl}
                onChange={(e) => updateSettings({ appsScriptUrl: e.target.value })}
                placeholder="https://script.google.com/macros/s/.../exec"
              />
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Назва папки">
              <Input
                value={settings.folderName}
                onChange={(e) => updateSettings({ folderName: e.target.value })}
              />
            </Field>
            <Field label="ID книги (Spreadsheet ID)">
              <Input
                value={settings.spreadsheetId}
                onChange={(e) => updateSettings({ spreadsheetId: e.target.value })}
                className="font-mono text-xs"
              />
            </Field>
            <Field label="Інтервал авто-синхронізації (сек)">
              <Input
                type="number"
                min={5}
                max={300}
                value={settings.pollingIntervalSec}
                onChange={(e) => updateSettings({ pollingIntervalSec: Number(e.target.value) })}
              />
            </Field>
            <Field label="Емуляція затримки (мс)">
              <Input
                type="number"
                min={0}
                max={3000}
                step={50}
                value={settings.simulatedLatencyMs}
                onChange={(e) => updateSettings({ simulatedLatencyMs: Number(e.target.value) })}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.simulateOffline}
              onChange={(e) => updateSettings({ simulateOffline: e.target.checked })}
              className="rounded accent-indigo-500"
            />
            <WifiOff className="h-4 w-4 text-slate-400" />
            Емулювати офлайн-режим (накопичувати зміни в Outbox)
          </label>
        </Card>

        <Card className="p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Керування чергою та тестування</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-slate-500 dark:text-slate-400">Операцій в Outbox</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{outbox.length}</div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-slate-500 dark:text-slate-400">Відкритих конфліктів</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">{syncState.conflicts.length}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => void syncNow()}>
              <RefreshCw className="h-4 w-4" />
              Синхронізувати зараз
            </Button>
            <Button variant="secondary" size="sm" onClick={simulateConflict}>
              <AlertTriangle className="h-4 w-4" />
              Змоделювати конфлікт
            </Button>
            <Button variant="secondary" size="sm" onClick={simulateRateLimit}>
              Тест HTTP 429 backoff
            </Button>
            <Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
              <RotateCcw className="h-4 w-4" />
              Скинути демо-дані
            </Button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Остання синхронізація: {formatDateTimeRu(syncState.lastSyncedAt)}
          </p>
        </Card>
      </div>

      {/* Outbox Queue Viewer */}
      <Card className="p-5 space-y-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Черга Outbox ({outbox.length})</h3>
        {outbox.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Усі локальні зміни застосовано, черга порожня.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Аркуш</th>
                  <th className="px-3 py-2 font-medium">ID запису</th>
                  <th className="px-3 py-2 font-medium">Операція</th>
                  <th className="px-3 py-2 font-medium">Базова версія</th>
                  <th className="px-3 py-2 font-medium">Створено</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {outbox.map((op) => (
                  <tr key={op.id}>
                    <td className="px-3 py-2 font-semibold">{op.sheet}</td>
                    <td className="px-3 py-2 font-mono">{op.entityId}</td>
                    <td className="px-3 py-2">{op.opType}</td>
                    <td className="px-3 py-2 tabular-nums">v{op.baseVersion}</td>
                    <td className="px-3 py-2 tabular-nums">{formatDateTimeRu(op.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmReset}
        title="Скинути всі дані до демо-стану?"
        message="Усі локальні правки та чергу синхронізації буде перезаписано вихідним демо-набором (24 співробітники, 7 локацій, зайнятість, активи та відпустки)."
        confirmLabel="Скинути"
        danger
        onConfirm={() => {
          resetDemoData();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}

