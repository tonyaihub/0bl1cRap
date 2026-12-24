import React, { useMemo, useState } from 'react';
import { Download, Search, UserPlus, Clock, MapPin } from 'lucide-react';
import { DailyLog, Employee, LocationAssignment } from '../../core/types';
import { useApp } from '../../core/appContext';
import { Avatar, Button, Field, Input, Modal, Select, StatusTag } from '../../core/ui';
import { exportToCsv } from '../../core/csv';
import { formatDateRu, formatShortName, nowIso, parseCsvIds, todayIso, uid } from '../../core/utils';

export interface UnassignedRow {
  employee: Employee;
  absenceReason: 'vacation' | 'sick' | 'business_trip' | null;
  lastLocationName: string;
  lastSeenDate: string;
  departmentLabel: string;
}

export function UnassignedModal({
  open,
  onClose,
  targetDate,
  rows,
}: {
  open: boolean;
  onClose: () => void;
  targetDate: string;
  rows: UnassignedRow[];
}) {
  const { db, can, upsertRecord, pushToast, openEmployeeModal, session } = useApp();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'free' | 'absent'>('all');

  const [quickAssignEmp, setQuickAssignEmp] = useState<Employee | null>(null);
  const [quickCheckInEmp, setQuickCheckInEmp] = useState<Employee | null>(null);

  const [locId, setLocId] = useState('');
  const [actionId, setActionId] = useState('');
  const [startDate, setStartDate] = useState(targetDate);
  const [endDate, setEndDate] = useState('');
  const [note, setNote] = useState('');

  const canAssign = can('LocationAssignments').canCreate || can('Locations').canEdit;
  const canLog = can('DailyLogs').canCreate;

  const departments = useMemo(
    () => db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'department' && d.isActive),
    [db.Dictionaries]
  );

  const activeLocations = useMemo(
    () => db.Locations.filter((l) => !l.isArchived && l.status !== 'inactive'),
    [db.Locations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (availabilityFilter === 'free' && r.absenceReason) return false;
      if (availabilityFilter === 'absent' && !r.absenceReason) return false;
      if (deptFilter !== 'all' && r.employee.departmentId !== deptFilter) return false;
      if (!q) return true;
      return (
        r.employee.fullName.toLowerCase().includes(q) ||
        r.employee.roleTitle.toLowerCase().includes(q) ||
        r.employee.tags.toLowerCase().includes(q) ||
        r.departmentLabel.toLowerCase().includes(q)
      );
    });
  }, [rows, search, deptFilter, availabilityFilter]);

  const handleOpenAssign = (emp: Employee) => {
    setQuickCheckInEmp(null);
    setQuickAssignEmp(emp);
    const firstLoc = activeLocations[0]?.id ?? '';
    setLocId(firstLoc);
    setActionId(db.Actions.find((a) => !a.isArchived && a.isActive)?.id ?? '');
    setStartDate(targetDate);
    setEndDate('');
    setNote('');
  };

  const handleOpenCheckIn = (emp: Employee) => {
    setQuickAssignEmp(null);
    setQuickCheckInEmp(emp);
    const allowedIds = parseCsvIds(emp.allowedLocationIds);
    const matchingLoc = activeLocations.find(
      (l) => l.status === 'active' && (allowedIds.includes('*') || allowedIds.includes(l.id))
    );
    setLocId(matchingLoc?.id ?? activeLocations[0]?.id ?? '');
    setActionId(db.Actions.find((a) => !a.isArchived && a.isActive)?.id ?? '');
    setNote('');
  };

  const selectedLocActions = useMemo(() => {
    const loc = db.Locations.find((l) => l.id === locId);
    if (!loc) return db.Actions.filter((a) => !a.isArchived && a.isActive);
    const ids = parseCsvIds(loc.allowedActionIds);
    return db.Actions.filter((a) => !a.isArchived && a.isActive && (ids.includes('*') || ids.includes(a.id)));
  }, [db.Locations, db.Actions, locId]);

  const submitAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAssignEmp || !locId) return;
    const act = db.Actions.find((a) => a.id === actionId);
    const record: LocationAssignment = {
      id: uid('la'),
      locationId: locId,
      employeeId: quickAssignEmp.id,
      roleOrAction: act?.name ?? 'Призначений з дашборду',
      startDate,
      endDate,
      status: startDate > todayIso() ? 'planned' : 'active',
      note,
      version: 1,
      updatedAt: nowIso(),
      updatedBy: session.email,
      isArchived: false,
    };
    const res = upsertRecord('LocationAssignments', record);
    if (res.ok) {
      pushToast('success', `${quickAssignEmp.fullName} призначено на локацію`);
      setQuickAssignEmp(null);
    }
  };

  const submitCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCheckInEmp || !locId || !actionId) return;
    const record: DailyLog = {
      id: uid('dl'),
      date: targetDate,
      employeeId: quickCheckInEmp.id,
      locationId: locId,
      actionId,
      startTime: '09:00',
      endTime: '17:00',
      hours: 8,
      status: 'in_progress',
      comment: note || 'Швидка відмітка зі списку незалучених',
      version: 1,
      updatedAt: nowIso(),
      updatedBy: session.email,
      isArchived: false,
    };
    const res = upsertRecord('DailyLogs', record);
    if (res.ok) {
      pushToast('success', `Відмітку за ${formatDateRu(targetDate)} створено`);
      setQuickCheckInEmp(null);
    }
  };

  const handleExport = () => {
    const showPhone = can('Employees').canEdit || can('AdminPanel').canManage;
    const headers = [
      { key: 'fullName', label: 'ПІБ' },
      { key: 'roleTitle', label: 'Посада' },
      { key: 'department', label: 'Відділ' },
      { key: 'availability', label: 'Доступність' },
      { key: 'lastLocation', label: 'Остання локація' },
      { key: 'lastDate', label: 'Дата останнього виходу' },
      ...(showPhone ? [{ key: 'phone', label: 'Телефон' }] : []),
    ];
    exportToCsv(
      `unassigned_${targetDate}.csv`,
      headers,
      filtered.map((r) => ({
        fullName: r.employee.fullName,
        roleTitle: r.employee.roleTitle,
        department: r.departmentLabel,
        availability:
          r.absenceReason === 'vacation'
            ? 'У відпустці'
            : r.absenceReason === 'sick'
              ? 'Лікарняний'
              : r.absenceReason === 'business_trip'
                ? 'Відрядження'
                : 'Вільний',
        lastLocation: r.lastLocationName,
        lastDate: r.lastSeenDate ? formatDateRu(r.lastSeenDate) : '—',
        phone: r.employee.phone,
      }))
    );
    pushToast('success', `Експортовано записів: ${filtered.length}`);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="2xl"
      title={`Незалучені співробітники — ${formatDateRu(targetDate)}`}
      subtitle={`Знайдено: ${filtered.length} із ${rows.length}`}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {can('Employees').canExport ? (
            <Button variant="secondary" size="sm" onClick={handleExport}>
              <Download className="h-4 w-4" />
              Експорт CSV
            </Button>
          ) : (
            <div />
          )}
          <Button variant="secondary" onClick={onClose}>
            Закрити
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ПІБ, роль, тег..."
              className="pl-9"
            />
          </div>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="all">Усі відділи</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(
              [
                ['all', 'Усі'],
                ['free', 'Вільні'],
                ['absent', 'Відсутні'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setAvailabilityFilter(k)}
                className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  availabilityFilter === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Inline quick forms */}
        {quickAssignEmp && (
          <form onSubmit={submitAssign} className="rounded-xl border border-indigo-500/35 bg-indigo-500/5 p-4 space-y-3">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Призначити на локацію: {formatShortName(quickAssignEmp.fullName)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Field label="Локація" required>
                <Select value={locId} onChange={(e) => setLocId(e.target.value)} required>
                  {activeLocations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Дія">
                <Select value={actionId} onChange={(e) => setActionId(e.target.value)}>
                  {selectedLocActions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Дата з" required>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              </Field>
              <Field label="Дата по">
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setQuickAssignEmp(null)}>
                Скасувати
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Зберегти призначення
              </Button>
            </div>
          </form>
        )}

        {quickCheckInEmp && (
          <form onSubmit={submitCheckIn} className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-3">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Відмітити за {formatDateRu(targetDate)}: {formatShortName(quickCheckInEmp.fullName)}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Локація" required>
                <Select value={locId} onChange={(e) => setLocId(e.target.value)} required>
                  {activeLocations.filter((l) => l.status === 'active').map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Дія" required>
                <Select value={actionId} onChange={(e) => setActionId(e.target.value)} required>
                  {selectedLocActions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Коментар">
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Нотатка..." />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setQuickCheckInEmp(null)}>
                Скасувати
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Відмітити вихід
              </Button>
            </div>
          </form>
        )}

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Співробітник</th>
                <th className="px-4 py-2.5 font-medium">Відділ</th>
                <th className="px-4 py-2.5 font-medium">Статус</th>
                <th className="px-4 py-2.5 font-medium">Остання локація / вихід</th>
                {(canAssign || canLog) && <th className="px-4 py-2.5 text-right font-medium">Дії</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Усі співробітники залучені або немає збігів за фільтром
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.employee.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(r.employee.id)}
                        className="flex items-center gap-2.5 text-left hover:opacity-80 transition-opacity cursor-pointer group"
                      >
                        <Avatar name={r.employee.fullName} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                            {formatShortName(r.employee.fullName)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {r.employee.roleTitle}
                          </div>
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">{r.departmentLabel}</td>
                    <td className="px-4 py-3">
                      {r.absenceReason === 'vacation' && <StatusTag tone="sky">У відпустці</StatusTag>}
                      {r.absenceReason === 'sick' && <StatusTag tone="rose">Лікарняний</StatusTag>}
                      {r.absenceReason === 'business_trip' && <StatusTag tone="amber">Відрядження</StatusTag>}
                      {!r.absenceReason && <StatusTag tone="emerald">Вільний</StatusTag>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        <span>{r.lastLocationName || 'Немає історії'}</span>
                      </div>
                      {r.lastSeenDate && (
                        <span className="mt-0.5 block tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateRu(r.lastSeenDate)}
                        </span>
                      )}
                    </td>
                    {(canAssign || canLog) && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {canAssign && (
                            <Button variant="secondary" size="sm" onClick={() => handleOpenAssign(r.employee)}>
                              <UserPlus className="h-3.5 w-3.5" />
                              Призначити
                            </Button>
                          )}
                          {canLog && !r.absenceReason && (
                            <Button variant="ghost" size="sm" onClick={() => handleOpenCheckIn(r.employee)}>
                              <Clock className="h-3.5 w-3.5" />
                              Відмітити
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
      </div>
    </Modal>
  );
}
