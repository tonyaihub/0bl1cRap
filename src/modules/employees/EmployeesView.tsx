import React, { useMemo, useState } from 'react';
import { MapPin, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { Employee, EmployeeStatus, Shift } from '../../core/types';
import { useApp } from '../../core/appContext';
import { canAccessEmployeeByScope } from '../../core/permissions';
import { getShiftDefinitions } from '../../core/shiftTypes';
import { getLatestDailyLogsByEmpDate, mergeShiftsWithDailyLogs } from '../../core/shiftSync';
import { Avatar, Button, Card, ConfirmDialog, Drawer, Field, Input, Select, StatusTag, Textarea } from '../../core/ui';
import { ACTION_COLOR_STYLES, cn, formatDateRu, formatShortName, generatePinCode, nowIso, parseCsvIds, todayIso, uid } from '../../core/utils';

export const EMP_STATUS_META: Record<EmployeeStatus, { label: string; tone: 'emerald' | 'sky' | 'rose' | 'amber' | 'slate' }> = {
  active: { label: 'Активний', tone: 'emerald' },
  vacation: { label: 'Відпустка', tone: 'sky' },
  sick: { label: 'Лікарняний', tone: 'rose' },
  business_trip: { label: 'Відрядження', tone: 'amber' },
  inactive: { label: 'Неактивний', tone: 'slate' },
  dismissed: { label: 'Звільнений', tone: 'slate' },
};

const STATUS_DOT_CLASSES: Record<'emerald' | 'sky' | 'rose' | 'amber' | 'slate', string> = {
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  slate: 'bg-slate-400 dark:bg-slate-500',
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
    openEmployeeShifts,
    getLocationName,
  } = useApp();
  const perm = can('Employees');
  const today = todayIso();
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

  const shiftDefs = useMemo(() => getShiftDefinitions(db.Dictionaries), [db.Dictionaries]);

  const rankOptions = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'rank' && d.isActive).sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries]
  );

  const roleTitleOptions = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'roleTitle' && d.isActive).sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries]
  );

  const getShiftMeta = (key: string) => {
    const action = db.Actions.find((a) => !a.isArchived && (a.id === key || a.name === key));
    if (action) {
      return {
        label: action.name,
        cls: ACTION_COLOR_STYLES[action.color] ?? ACTION_COLOR_STYLES.slate,
      };
    }
    const def = shiftDefs.find((d) => d.key === key);
    if (def) {
      return {
        label: def.label,
        cls: def.cls,
      };
    }
    return {
      label: key,
      cls: ACTION_COLOR_STYLES.slate,
    };
  };

  const latestDailyLogsMap = useMemo(
    () => getLatestDailyLogsByEmpDate(db.DailyLogs),
    [db.DailyLogs]
  );

  const resolveShiftLocationId = (employeeId: string, shift: Shift): string => {
    if (shift.locationId) return shift.locationId;
    const fromLog = latestDailyLogsMap.get(`${employeeId}__${shift.date}`)?.locationId;
    if (fromLog) return fromLog;
    if (shift.shiftType === 'vacation' || shift.shiftType === 'sick' || shift.shiftType === 'day_off') {
      return '';
    }
    const assign = db.LocationAssignments.find(
      (la) =>
        !la.isArchived &&
        la.employeeId === employeeId &&
        la.status !== 'completed' &&
        la.startDate <= shift.date &&
        (!la.endDate || la.endDate >= shift.date)
    );
    return assign?.locationId ?? '';
  };

  const currentLocationMap = useMemo(() => {
    const map = new Map<string, string>();
    const activeLocIds = new Set(db.Locations.filter((l) => !l.isArchived).map((l) => l.id));

    for (const emp of db.Employees) {
      if (emp.isArchived) continue;
      const todayShift = db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === emp.id && s.date === today
      );
      if (todayShift?.locationId && activeLocIds.has(todayShift.locationId)) {
        map.set(emp.id, todayShift.locationId);
        continue;
      }

      const todayLog = latestDailyLogsMap.get(`${emp.id}__${today}`);
      if (todayLog?.locationId && activeLocIds.has(todayLog.locationId)) {
        map.set(emp.id, todayLog.locationId);
        continue;
      }

      if (todayShift && (todayShift.shiftType === 'vacation' || todayShift.shiftType === 'sick' || todayShift.shiftType === 'day_off')) {
        continue;
      }

      const assign = db.LocationAssignments.find(
        (la) =>
          !la.isArchived &&
          la.employeeId === emp.id &&
          la.status !== 'completed' &&
          la.startDate <= today &&
          (!la.endDate || la.endDate >= today) &&
          activeLocIds.has(la.locationId)
      );
      if (assign) {
        map.set(emp.id, assign.locationId);
      }
    }
    return map;
  }, [db.Employees, db.Locations, db.Shifts, latestDailyLogsMap, db.LocationAssignments, today]);

  const detailEmpShifts = useMemo(() => {
    if (!detailEmp) return [];
    return mergeShiftsWithDailyLogs(db.Shifts, db.DailyLogs)
      .filter((s) => s.employeeId === detailEmp.id)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db.Shifts, db.DailyLogs, detailEmp]);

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

  const allSelected = visibleEmployees.length > 0 && selectedIds.length === visibleEmployees.length;

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Персонал</h1>
          <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
            Реєстр співробітників ({visibleEmployees.length}) · область видимості: {perm.scope === 'all' ? 'усі записи' : perm.scope === 'location' ? 'свої локації' : 'лише свій запис'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {perm.canCreate && (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Додати співробітника
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3 sm:p-4">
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

      {/* Mobile card list */}
      <Card className="overflow-hidden sm:hidden">
        {visibleEmployees.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Співробітників не знайдено
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {visibleEmployees.map((emp) => {
              const st = EMP_STATUS_META[emp.status];
              const curLocId = currentLocationMap.get(emp.id) ?? '';
              const curLocName = curLocId ? getLocationName(curLocId) : '';
              const selectable = perm.canEdit || perm.canArchive;
              return (
                <div
                  key={emp.id}
                  onClick={() => {
                    setDetailEmpId(emp.id);
                    setDetailTab('profile');
                  }}
                  className="flex cursor-pointer items-center gap-3 px-3 py-2.5 sm:px-4 sm:py-3.5 active:bg-slate-50 dark:active:bg-slate-800/50"
                >
                  {selectable && (
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(emp.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, emp.id] : prev.filter((id) => id !== emp.id)
                        )
                      }
                      className="shrink-0 rounded border-slate-400 accent-indigo-500"
                    />
                  )}
                  <div className="relative shrink-0">
                    <Avatar name={emp.fullName} size="md" />
                    <span
                      title={st.label}
                      aria-label={st.label}
                      className={cn(
                        'absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900',
                        STATUS_DOT_CLASSES[st.tone]
                      )}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {formatShortName(emp.fullName)}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {[emp.rank, emp.roleTitle].filter(Boolean).join(' · ') || '—'}
                    </div>
                    {curLocName && curLocName !== '—' && (
                      <div className="mt-1 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{curLocName}</span>
                      </div>
                    )}
                  </div>
                  <StatusTag tone={st.tone}>{st.label}</StatusTag>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Table */}
      <Card className="hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                {(perm.canEdit || perm.canArchive) && (
                  <th className="w-10 px-3 py-2 sm:px-4 sm:py-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => setSelectedIds(e.target.checked ? visibleEmployees.map((x) => x.id) : [])}
                      className="rounded border-slate-400 accent-indigo-500"
                    />
                  </th>
                )}
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Співробітник</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Звання</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Посада</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Локація</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {visibleEmployees.length === 0 ? (
                <tr>
                  <td colSpan={perm.canEdit || perm.canArchive ? 5 : 4} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Співробітників не знайдено
                  </td>
                </tr>
              ) : (
                visibleEmployees.map((emp) => {
                  const st = EMP_STATUS_META[emp.status];
                  const curLocId = currentLocationMap.get(emp.id) ?? '';
                  const curLocName = curLocId ? getLocationName(curLocId) : '';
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
                        <td className="px-3 py-2 sm:px-4 sm:py-3" onClick={(e) => e.stopPropagation()}>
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
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="relative shrink-0">
                            <Avatar name={emp.fullName} size="sm" />
                            <span
                              title={st.label}
                              aria-label={st.label}
                              className={cn(
                                'absolute -top-0.5 -left-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900',
                                STATUS_DOT_CLASSES[st.tone]
                              )}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{formatShortName(emp.fullName)}</div>
                            {emp.callsign && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {emp.callsign}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        <div className="text-xs text-slate-700 dark:text-slate-300">{emp.rank || '—'}</div>
                      </td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{emp.roleTitle}</div>
                      </td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        {curLocName && curLocName !== '—' ? (
                          <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="truncate max-w-[200px]">{curLocName}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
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
                  ['assets', 'Майно'],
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Звання</span>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{detailEmp.rank || '—'}</div>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Позивний</span>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{detailEmp.callsign || '—'}</div>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Посада</span>
                  <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{detailEmp.roleTitle || '—'}</div>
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
                      Профіль акаунта
                    </Button>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'shifts' && (
              <div className="space-y-2">
                {detailEmpShifts.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Записів зайнятості у графіку ще немає
                  </p>
                ) : (
                  <>
                    {detailEmpShifts.slice(0, 6).map((s) => {
                      const meta = getShiftMeta(s.shiftType);
                      const locId = resolveShiftLocationId(detailEmp.id, s);
                      const locName = locId ? getLocationName(locId) : '';
                      const isToday = s.date === today;
                      return (
                        <div
                          key={s.id}
                          className={cn(
                            'rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5',
                            isToday
                              ? 'border-emerald-500/40 bg-emerald-500/[0.06]'
                              : 'border-slate-200 dark:border-slate-800'
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatDateRu(s.date)}
                              </span>
                              {isToday && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  Сьогодні
                                </span>
                              )}
                            </div>
                            <span
                              className={cn(
                                'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
                                meta.cls
                              )}
                            >
                              {meta.label}
                            </span>
                          </div>
                          {locName && locName !== '—' && (
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span className="truncate">{locName}</span>
                            </div>
                          )}
                          {s.note && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-wrap">
                              {s.note}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          const empId = detailEmp.id;
                          setDetailEmpId(null);
                          openEmployeeShifts(empId);
                        }}
                      >
                        Показати ще..
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}

            {detailTab === 'assets' && (
              <div className="space-y-2">
                {db.Assets.filter((a) => !a.isArchived && (a.receivedById || a.employeeId) === detailEmp.id).map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-slate-100">{a.assetName}</div>
                      <div className="text-slate-500 font-mono">{a.serialNumber} · видано {formatDateRu(a.assignedAt)}</div>
                    </div>
                    <StatusTag tone={a.status === 'assigned' ? 'emerald' : 'slate'}>{a.status === 'assigned' ? 'Видано' : a.status}</StatusTag>
                  </div>
                ))}
                {db.Assets.filter((a) => !a.isArchived && (a.receivedById || a.employeeId) === detailEmp.id).length === 0 && (
                  <p className="text-sm text-slate-500">Виданого майна немає</p>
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
              <Input
                value={form.rank ?? ''}
                onChange={(e) => setForm({ ...form, rank: e.target.value })}
                list="emp-ranks-list"
                placeholder="напр. солдат, сержант..."
              />
              <datalist id="emp-ranks-list">
                {rankOptions.map((r) => (
                  <option key={r.id} value={r.label} />
                ))}
              </datalist>
            </Field>
            <Field label="Позивний">
              <Input value={form.callsign ?? ''} onChange={(e) => setForm({ ...form, callsign: e.target.value })} />
            </Field>
            <Field label="Посада">
              <Input
                value={form.roleTitle ?? ''}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                list="emp-role-titles-list"
              />
              <datalist id="emp-role-titles-list">
                {roleTitleOptions.map((r) => (
                  <option key={r.id} value={r.label} />
                ))}
              </datalist>
            </Field>
            <Field label="День народження">
              <Input type="date" value={form.birthDate ?? ''} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Телефон">
              <Input value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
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
