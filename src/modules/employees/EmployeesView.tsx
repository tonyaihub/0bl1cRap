import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { Employee, EmployeeStatus } from '../../core/types';
import { useApp } from '../../core/appContext';
import { canAccessEmployeeByScope } from '../../core/permissions';
import { exportToCsv } from '../../core/csv';
import { Avatar, Button, Card, ConfirmDialog, Drawer, Field, Input, Select, StatusTag, Textarea } from '../../core/ui';
import { cn, formatDateRu, formatShortName, generatePinCode, nowIso, parseCsvIds, todayIso, uid } from '../../core/utils';

export const EMP_STATUS_META: Record<EmployeeStatus, { label: string; tone: 'emerald' | 'sky' | 'rose' | 'amber' | 'slate' }> = {
  active: { label: 'Активний', tone: 'emerald' },
  vacation: { label: 'Відпустка', tone: 'sky' },
  sick: { label: 'Лікарняний', tone: 'rose' },
  business_trip: { label: 'Відрядження', tone: 'amber' },
  inactive: { label: 'Неактивний', tone: 'slate' },
  dismissed: { label: 'Звільнений', tone: 'slate' },
};

export function EmployeesView() {
  const {
    db,
    session,
    can,
    upsertRecord,
    batchUpsertRecords,
    batchDeleteRecords,
    pushToast,
    setProfileModalOpen,
  } = useApp();
  const perm = can('Employees');
  const allLocIds = useMemo(() => db.Locations.map((l) => l.id), [db.Locations]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');
  const [locFilter, setLocFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [detailEmpId, setDetailEmpId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'profile' | 'shifts' | 'assets'>('profile');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState<Partial<Employee>>({});
  const [confirmArchive, setConfirmArchive] = useState<Employee[] | null>(null);

  const visibleEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.Employees.filter((e) => {
      if (e.isArchived) return false;
      if (!canAccessEmployeeByScope(session, perm.scope, e.id, e.allowedLocationIds, allLocIds)) return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (locFilter !== 'all') {
        const ids = parseCsvIds(e.allowedLocationIds);
        if (!ids.includes('*') && !ids.includes(locFilter)) return false;
      }
      if (!q) return true;
      return (
        e.fullName.toLowerCase().includes(q) ||
        (e.rank ?? '').toLowerCase().includes(q) ||
        (e.callsign ?? '').toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q)
      );
    });
  }, [db.Employees, session, perm.scope, allLocIds, statusFilter, locFilter, search]);

  const detailEmp = useMemo(() => db.Employees.find((e) => e.id === detailEmpId) ?? null, [db.Employees, detailEmpId]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      code: `T-${String(db.Employees.length + 1).padStart(3, '0')}`,
      fullName: '',
      rank: '',
      callsign: '',
      birthDate: '',
      email: '',
      phone: '',
      departmentId: db.Dictionaries.find((d) => !d.isArchived && d.dictType === 'department' && d.isActive)?.id ?? '',
      roleTitle: '',
      managerId: 'emp-01',
      status: 'active',
      hireDate: todayIso(),
      tags: '',
      notes: '',
      allowedLocationIds: '*',
      pinCode: generatePinCode(),
    });
    setFormOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setForm({ ...emp });
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const record: Employee = editing
      ? { ...editing, ...(form as Employee) }
      : {
          id: uid('emp'),
          code: form.code || `T-${String(db.Employees.length + 1).padStart(3, '0')}`,
          fullName: form.fullName ?? '',
          rank: form.rank ?? '',
          callsign: form.callsign ?? '',
          birthDate: form.birthDate ?? '',
          email: form.email ?? '',
          phone: form.phone ?? '',
          departmentId: form.departmentId ?? '',
          roleTitle: form.roleTitle ?? '',
          managerId: form.managerId ?? '',
          status: (form.status as EmployeeStatus) ?? 'active',
          hireDate: form.hireDate ?? todayIso(),
          tags: form.tags ?? '',
          notes: form.notes ?? '',
          allowedLocationIds: form.allowedLocationIds ?? '*',
          pinCode: form.pinCode ?? generatePinCode(),
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };
    const res = upsertRecord('Employees', record);
    if (res.ok) {
      pushToast('success', editing ? 'Картку співробітника оновлено' : 'Співробітника додано');
      setFormOpen(false);
    }
  };

  const handleBulkStatus = (status: EmployeeStatus) => {
    const targets = db.Employees.filter((e) => selectedIds.includes(e.id));
    if (targets.length === 0) return;
    const res = batchUpsertRecords(
      'Employees',
      targets.map((e) => ({ ...e, status }))
    );
    if (res.ok) {
      pushToast('success', `Оновлено співробітників: ${res.count}`);
      setSelectedIds([]);
    }
  };

  const confirmBulkDelete = () => {
    if (!confirmArchive) return;
    const deletable = confirmArchive.filter((e) => e.id !== session.employeeId);
    const skippedSelf = deletable.length !== confirmArchive.length;
    if (deletable.length === 0) {
      pushToast('warning', 'Не можна видалити поточного користувача');
      setConfirmArchive(null);
      return;
    }
    const ids = deletable.map((e) => e.id);
    const res = batchDeleteRecords('Employees', ids);
    if (res.ok) {
      const urIds = db.UsersRoles.filter((u) => ids.includes(u.employeeId)).map((u) => u.id);
      if (urIds.length > 0) {
        batchDeleteRecords('UsersRoles', urIds);
      }
      pushToast(
        skippedSelf ? 'warning' : 'success',
        skippedSelf
          ? `Видалено: ${res.count} (поточного користувача пропущено)`
          : `Видалено співробітників: ${res.count}`
      );
      setSelectedIds([]);
      if (detailEmpId && ids.includes(detailEmpId)) {
        setDetailEmpId(null);
      }
    }
    setConfirmArchive(null);
  };

  const handleExport = () => {
    const showSensitive = perm.canEdit || can('AdminPanel').canManage;
    exportToCsv(
      'employees.csv',
      [
        { key: 'fullName', label: 'ПІБ' },
        { key: 'rank', label: 'Звання' },
        { key: 'callsign', label: 'Позивний' },
        { key: 'birthDate', label: 'День народження' },
        { key: 'roleTitle', label: 'Посада' },
        { key: 'status', label: 'Статус' },
        ...(showSensitive ? [{ key: 'phone', label: 'Телефон' }] : []),
      ],
      visibleEmployees.map((e) => ({
        fullName: e.fullName,
        rank: e.rank ?? '',
        callsign: e.callsign ?? '',
        birthDate: e.birthDate ? formatDateRu(e.birthDate) : '',
        roleTitle: e.roleTitle,
        status: EMP_STATUS_META[e.status].label,
        phone: e.phone,
      }))
    );
    pushToast('success', `Вивантажено ${visibleEmployees.length} співробітників`);
  };

  const allSelected = visibleEmployees.length > 0 && selectedIds.length === visibleEmployees.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Персонал</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Реєстр співробітників ({visibleEmployees.length}) · область видимості: {perm.scope === 'all' ? 'усі записи' : perm.scope === 'location' ? 'свої локації' : 'лише свій запис'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {perm.canExport && (
            <Button variant="secondary" size="sm" onClick={handleExport}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
          )}
          {perm.canCreate && (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Додати співробітника
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ПІБ, звання, позивний, посада..."
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}>
            <option value="all">Усі статуси</option>
            {Object.entries(EMP_STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <Select value={locFilter} onChange={(e) => setLocFilter(e.target.value)}>
            <option value="all">Усі локації</option>
            {db.Locations.filter((l) => !l.isArchived).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </div>

        {selectedIds.length > 0 && (perm.canEdit || perm.canArchive) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              Обрано: {selectedIds.length}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {perm.canEdit && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => handleBulkStatus('active')}>
                    Зробити активними
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => handleBulkStatus('vacation')}>
                    У відпустку
                  </Button>
                </>
              )}
              {perm.canArchive && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmArchive(db.Employees.filter((e) => selectedIds.includes(e.id)))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Видалити
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                {(perm.canEdit || perm.canArchive) && (
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => setSelectedIds(e.target.checked ? visibleEmployees.map((x) => x.id) : [])}
                      className="rounded border-slate-400 accent-indigo-500"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-medium">Співробітник</th>
                <th className="px-4 py-3 font-medium">Посада</th>
                <th className="px-4 py-3 font-medium">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {visibleEmployees.length === 0 ? (
                <tr>
                  <td colSpan={perm.canEdit || perm.canArchive ? 4 : 3} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Співробітників не знайдено
                  </td>
                </tr>
              ) : (
                visibleEmployees.map((emp) => {
                  const st = EMP_STATUS_META[emp.status];
                  return (
                    <tr
                      key={emp.id}
                      onClick={() => {
                        setDetailEmpId(emp.id);
                        setDetailTab('profile');
                      }}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      {(perm.canEdit || perm.canArchive) && (
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(emp.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, emp.id] : prev.filter((id) => id !== emp.id)
                              )
                            }
                            className="rounded border-slate-400 accent-indigo-500"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={emp.fullName} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{formatShortName(emp.fullName)}</div>
                            {(emp.rank || emp.callsign) && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {[emp.rank, emp.callsign].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{emp.roleTitle}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag tone={st.tone}>{st.label}</StatusTag>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Employee Detail Drawer with linked module tabs */}
      <Drawer
        open={Boolean(detailEmp)}
        onClose={() => setDetailEmpId(null)}
        title={detailEmp?.fullName ?? ''}
        subtitle={
          detailEmp
            ? [detailEmp.rank, detailEmp.callsign, detailEmp.roleTitle].filter(Boolean).join(' · ')
            : ''
        }
        headerRight={
          detailEmp ? (
            <StatusTag tone={EMP_STATUS_META[detailEmp.status].tone}>{EMP_STATUS_META[detailEmp.status].label}</StatusTag>
          ) : null
        }
        footer={
          detailEmp && (perm.canEdit || perm.canArchive) ? (
            <>
              {perm.canArchive && (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={detailEmp.id === session.employeeId}
                  onClick={() => setConfirmArchive([detailEmp])}
                  title={
                    detailEmp.id === session.employeeId
                      ? 'Не можна видалити поточного користувача'
                      : 'Видалити'
                  }
                >
                  <Trash2 className="h-4 w-4" />
                  Видалити
                </Button>
              )}
              {perm.canEdit && (
                <Button variant="primary" size="sm" onClick={() => openEdit(detailEmp)}>
                  <Pencil className="h-4 w-4" />
                  Редагувати
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {detailEmp && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              {(
                [
                  ['profile', 'Профіль'],
                  ['shifts', 'Зайнятість'],
                  ['assets', 'Активи'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDetailTab(tab)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                    detailTab === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {detailTab === 'profile' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Звання</span>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{detailEmp.rank || '—'}</div>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Позивний</span>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{detailEmp.callsign || '—'}</div>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">День народження</span>
                  <div className="mt-0.5 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {detailEmp.birthDate ? formatDateRu(detailEmp.birthDate) : '—'}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Телефон</span>
                  <div className="mt-0.5 font-medium tabular-nums text-slate-900 dark:text-slate-100">
                    {perm.canEdit || can('AdminPanel').canManage ? detailEmp.phone || '—' : 'Приховано за RBAC'}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Примітки</span>
                  <p className="mt-0.5 text-slate-700 dark:text-slate-300">{detailEmp.notes || '—'}</p>
                </div>
                {detailEmp.id === session.employeeId && (
                  <div className="sm:col-span-2 border-t border-slate-200 dark:border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">Email для входу</span>
                      <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{session.email}</div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setDetailEmpId(null);
                        setProfileModalOpen(true);
                      }}
                    >
                      Змінити email та пароль
                    </Button>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'shifts' && (
              <div className="space-y-2">
                {db.Shifts.filter((s) => !s.isArchived && s.employeeId === detailEmp.id)
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .slice(0, 14)
                  .map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs">
                      <span className="tabular-nums font-medium text-slate-900 dark:text-slate-100">{formatDateRu(s.date)}</span>
                      <span className="text-slate-500 dark:text-slate-400">{s.shiftType}</span>
                      <span className="tabular-nums text-slate-700 dark:text-slate-300">План {s.plannedHours} год / Факт {s.actualHours} год</span>
                    </div>
                  ))}
              </div>
            )}

            {detailTab === 'assets' && (
              <div className="space-y-2">
                {db.Assets.filter((a) => !a.isArchived && a.employeeId === detailEmp.id).map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{a.assetName}</div>
                      <div className="text-slate-500 font-mono">{a.serialNumber} · видано {formatDateRu(a.assignedAt)}</div>
                    </div>
                    <StatusTag tone={a.status === 'assigned' ? 'emerald' : 'slate'}>{a.status === 'assigned' ? 'Видано' : a.status}</StatusTag>
                  </div>
                ))}
                {db.Assets.filter((a) => !a.isArchived && a.employeeId === detailEmp.id).length === 0 && (
                  <p className="text-sm text-slate-500">Виданих активів немає</p>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Create / Edit Drawer */}
      <Drawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Редагування співробітника' : 'Новий співробітник'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Field label="ПІБ" required>
                <Input value={form.fullName ?? ''} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
              </Field>
            </div>
            <Field label="Звання">
              <Input value={form.rank ?? ''} onChange={(e) => setForm({ ...form, rank: e.target.value })} placeholder="напр. солдат, сержант..." />
            </Field>
            <Field label="Позивний">
              <Input value={form.callsign ?? ''} onChange={(e) => setForm({ ...form, callsign: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Телефон">
              <Input value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="День народження">
              <Input type="date" value={form.birthDate ?? ''} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
            </Field>
            <Field label="Посада" required>
              <Input value={form.roleTitle ?? ''} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} required />
            </Field>
            <Field label="Статус">
              <Select value={form.status ?? 'active'} onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}>
                {Object.entries(EMP_STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Примітки">
                <Textarea rows={3} value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </Field>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Зберегти
            </Button>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={Boolean(confirmArchive)}
        title={
          confirmArchive && confirmArchive.length === 1
            ? `Видалити співробітника «${formatShortName(confirmArchive[0].fullName)}»?`
            : `Видалити обраних співробітників (${confirmArchive?.length ?? 0})?`
        }
        message="Записи співробітників та їхні ролі доступу буде видалено без можливості відновлення. Копія збережеться в журналі змін."
        confirmLabel="Видалити"
        danger
        onConfirm={confirmBulkDelete}
        onCancel={() => setConfirmArchive(null)}
      />
    </div>
  );
}
