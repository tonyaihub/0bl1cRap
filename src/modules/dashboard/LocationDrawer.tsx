import React, { useMemo, useState } from 'react';
import { MapPin, Package, UserPlus, Calendar, Plus, CheckCircle2, Trash2 } from 'lucide-react';
import { AssetStatus, LocationAssignment, LocationItem } from '../../core/types';
import { useApp } from '../../core/appContext';
import { Avatar, Button, ConfirmDialog, Drawer, Field, Input, Select, StatusTag, Textarea } from '../../core/ui';
import { getLocationTypeLabel } from '../../core/locationTypes';
import { cn, formatDateRu, formatShortName, nowIso, todayIso, uid } from '../../core/utils';

const ASSET_STATUS_META: Record<AssetStatus, { label: string; tone: 'emerald' | 'slate' | 'amber' | 'rose' }> = {
  assigned: { label: 'Видано', tone: 'emerald' },
  returned: { label: 'Повернуто', tone: 'slate' },
  maintenance: { label: 'На ремонті / ТО', tone: 'amber' },
  lost: { label: 'Втрачено', tone: 'rose' },
};

export function LocationStatusDot({
  status,
  className,
}: {
  status: LocationItem['status'];
  className?: string;
}) {
  const meta =
    status === 'active'
      ? { dot: 'bg-emerald-500', ping: 'bg-emerald-400', label: 'Активна', pulse: true }
      : status === 'in_development'
        ? { dot: 'bg-amber-500', ping: 'bg-amber-400', label: 'У розробці', pulse: true }
        : { dot: 'bg-slate-400 dark:bg-slate-500', ping: '', label: 'Неактивна', pulse: false };
  return (
    <span
      className={cn('relative inline-flex h-2.5 w-2.5 shrink-0', className)}
      title={meta.label}
      aria-label={meta.label}
    >
      {meta.pulse && (
        <span
          className={cn('absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping', meta.ping)}
        />
      )}
      <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', meta.dot)} />
    </span>
  );
}

export function LocationStatusBadge({ status }: { status: LocationItem['status'] }) {
  if (status === 'active') return <StatusTag tone="emerald">Активна</StatusTag>;
  if (status === 'in_development') return <StatusTag tone="amber">У розробці</StatusTag>;
  return <StatusTag tone="slate">Неактивна</StatusTag>;
}

interface MergedParticipant {
  key: string;
  employeeId: string;
  fullName: string;
  roleTitle: string;
  roleOrAction: string;
  startDate: string;
  endDate: string;
  source: 'assignment' | 'logs' | 'both';
  status: 'active' | 'planned' | 'completed';
  assignment?: LocationAssignment;
}

export function LocationDrawer({
  location,
  onClose,
}: {
  location: LocationItem | null;
  onClose: () => void;
}) {
  const { db, can, upsertRecord, deleteRecord, pushToast, getEmployeeName, openEmployeeModal, session } = useApp();
  const [filter, setFilter] = useState<'active' | 'planned' | 'completed' | 'all'>('active');
  const [assignOpen, setAssignOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<LocationAssignment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocationAssignment | null>(null);

  const [formEmpId, setFormEmpId] = useState('');
  const [formRoleOrAction, setFormRoleOrAction] = useState('');
  const [formStartDate, setFormStartDate] = useState(todayIso());
  const [formEndDate, setFormEndDate] = useState('');
  const [formStatus, setFormStatus] = useState<LocationAssignment['status']>('active');
  const [formNote, setFormNote] = useState('');

  const today = todayIso();
  const canEditAssign = can('Locations').canEdit || can('LocationAssignments').canCreate || can('DailyLogs').canEdit;

  const allowedActions = useMemo(
    () => db.Actions.filter((a) => !a.isArchived && a.isActive),
    [db.Actions]
  );

  const locationAssets = useMemo(() => {
    if (!location) return [];
    return db.Assets.filter((a) => !a.isArchived && a.locationId === location.id);
  }, [db.Assets, location]);

  const participants = useMemo<MergedParticipant[]>(() => {
    if (!location) return [];
    const map = new Map<string, MergedParticipant>();

    const assignments = db.LocationAssignments.filter((la) => !la.isArchived && la.locationId === location.id);
    for (const la of assignments) {
      const emp = db.Employees.find((e) => e.id === la.employeeId);
      if (!emp || emp.isArchived) continue;
      let computedStatus: MergedParticipant['status'] = la.status;
      if (la.status !== 'completed') {
        if (la.startDate > today) computedStatus = 'planned';
        else if (la.endDate && la.endDate < today) computedStatus = 'completed';
        else computedStatus = 'active';
      }
      map.set(`${la.employeeId}-${la.id}`, {
        key: `${la.employeeId}-${la.id}`,
        employeeId: la.employeeId,
        fullName: emp.fullName,
        roleTitle: emp.roleTitle,
        roleOrAction: la.roleOrAction || 'Призначений на локацію',
        startDate: la.startDate,
        endDate: la.endDate,
        source: 'assignment',
        status: computedStatus,
        assignment: la,
      });
    }

    // Aggregate DailyLogs for employees who logged work without explicit active assignment
    const logGroups = new Map<string, { minDate: string; maxDate: string; actionName: string }>();
    for (const dl of db.DailyLogs) {
      if (dl.isArchived || dl.locationId !== location.id) continue;
      const action = db.Actions.find((a) => a.id === dl.actionId);
      const prev = logGroups.get(dl.employeeId);
      if (!prev) {
        logGroups.set(dl.employeeId, {
          minDate: dl.date,
          maxDate: dl.date,
          actionName: action?.name ?? 'Відмітка',
        });
      } else {
        if (dl.date < prev.minDate) prev.minDate = dl.date;
        if (dl.date >= prev.maxDate) {
          prev.maxDate = dl.date;
          prev.actionName = action?.name ?? prev.actionName;
        }
      }
    }

    const assignedEmpIds = new Set(assignments.map((a) => a.employeeId));
    for (const [empId, info] of logGroups.entries()) {
      if (assignedEmpIds.has(empId)) {
        // mark matching assignment as 'both'
        for (const p of map.values()) {
          if (p.employeeId === empId) p.source = 'both';
        }
        continue;
      }
      const emp = db.Employees.find((e) => e.id === empId);
      if (!emp || emp.isArchived) continue;
      map.set(`log-${empId}`, {
        key: `log-${empId}`,
        employeeId: empId,
        fullName: emp.fullName,
        roleTitle: emp.roleTitle,
        roleOrAction: info.actionName,
        startDate: info.minDate,
        endDate: info.maxDate,
        source: 'logs',
        status: info.maxDate >= today ? 'active' : 'completed',
      });
    }

    return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'uk'));
  }, [db.LocationAssignments, db.DailyLogs, db.Employees, db.Actions, location, today]);

  const filtered = useMemo(() => {
    if (filter === 'all') return participants;
    return participants.filter((p) => p.status === filter);
  }, [participants, filter]);

  const counts = useMemo(
    () => ({
      active: participants.filter((p) => p.status === 'active').length,
      planned: participants.filter((p) => p.status === 'planned').length,
      completed: participants.filter((p) => p.status === 'completed').length,
      all: participants.length,
    }),
    [participants]
  );

  const openCreateForm = () => {
    setEditingAssignment(null);
    setFormEmpId(db.Employees.find((e) => !e.isArchived && e.status === 'active')?.id ?? '');
    setFormRoleOrAction(allowedActions[0]?.name ?? '');
    setFormStartDate(today);
    setFormEndDate('');
    setFormStatus('active');
    setFormNote('');
    setAssignOpen(true);
  };

  const openEditForm = (la: LocationAssignment) => {
    setEditingAssignment(la);
    setFormEmpId(la.employeeId);
    setFormRoleOrAction(la.roleOrAction);
    setFormStartDate(la.startDate);
    setFormEndDate(la.endDate);
    setFormStatus(la.status);
    setFormNote(la.note);
    setAssignOpen(true);
  };

  const handleSaveAssignment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!location || !formEmpId || !formStartDate) return;
    const record: LocationAssignment = editingAssignment
      ? {
          ...editingAssignment,
          employeeId: formEmpId,
          roleOrAction: formRoleOrAction,
          startDate: formStartDate,
          endDate: formEndDate,
          status: formStatus,
          note: formNote,
        }
      : {
          id: uid('la'),
          locationId: location.id,
          employeeId: formEmpId,
          roleOrAction: formRoleOrAction || 'Робота на локації',
          startDate: formStartDate,
          endDate: formEndDate,
          status: formStartDate > today ? 'planned' : formStatus,
          note: formNote,
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };
    const res = upsertRecord('LocationAssignments', record);
    if (res.ok) {
      pushToast('success', editingAssignment ? 'Період призначення оновлено' : 'Співробітника призначено на локацію');
      setAssignOpen(false);
    }
  };

  const confirmDeleteAssignment = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('LocationAssignments', deleteTarget.id);
    if (res.ok) {
      pushToast('success', 'Призначення видалено');
      if (editingAssignment?.id === deleteTarget.id) {
        setAssignOpen(false);
        setEditingAssignment(null);
      }
    }
    setDeleteTarget(null);
  };

  return (
    <Drawer
      open={Boolean(location)}
      onClose={onClose}
      widthClass="max-w-3xl"
      title={location?.name ?? ''}
      titlePrefix={location ? <LocationStatusDot status={location.status} /> : undefined}
      subtitle={location ? getLocationTypeLabel(location.type, db.Dictionaries) : ''}
    >
      {location && (
        <div className="space-y-3 sm:space-y-4">
          {/* Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 p-4">
            {location.address?.trim() && (
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Адреса / розташування</div>
                <div className="mt-1 flex items-start gap-2 text-sm text-slate-900 dark:text-slate-100">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>{location.address}</span>
                </div>
              </div>
            )}
            <div className={!location.address?.trim() ? 'sm:col-span-2' : undefined}>
              <div className="text-xs text-slate-500 dark:text-slate-400">Відповідальний керівник</div>
              <div className="mt-1 flex items-center gap-2">
                {location.managerId ? (
                  <>
                    <Avatar name={getEmployeeName(location.managerId)} size="sm" />
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {getEmployeeName(location.managerId)}
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-slate-500">Не призначено</span>
                )}
              </div>
            </div>
            {location.description?.trim() && (
              <div className="sm:col-span-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">Нотатки</div>
                <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {location.description}
                </p>
              </div>
            )}
          </div>

          {/* Inline assign form */}
          {assignOpen && (
            <form
              onSubmit={handleSaveAssignment}
              className="rounded-xl border border-indigo-500/35 bg-indigo-500/5 p-4 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {editingAssignment ? 'Редагувати період призначення' : 'Призначити співробітника на локацію'}
                </h4>
                <button
                  type="button"
                  onClick={() => setAssignOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Скасувати
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Співробітник" required>
                  <Select value={formEmpId} onChange={(e) => setFormEmpId(e.target.value)} required>
                    <option value="">Оберіть співробітника...</option>
                    {db.Employees.filter((e) => !e.isArchived && e.status !== 'dismissed').map((e) => (
                      <option key={e.id} value={e.id}>
                        {formatShortName(e.fullName)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Дія / роль на локації">
                  <Input
                    value={formRoleOrAction}
                    onChange={(e) => setFormRoleOrAction(e.target.value)}
                    placeholder="Наприклад: Збірка вузлів"
                    list={`actions-list-${location.id}`}
                  />
                  <datalist id={`actions-list-${location.id}`}>
                    {allowedActions.map((a) => (
                      <option key={a.id} value={a.name} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Дата початку (З)" required>
                  <Input type="date" value={formStartDate} onChange={(e) => setFormStartDate(e.target.value)} required />
                </Field>
                <Field label="Дата закінчення (По)" hint="Залиште порожнім для «дотепер»">
                  <Input type="date" value={formEndDate} onChange={(e) => setFormEndDate(e.target.value)} />
                </Field>
                <Field label="Статус">
                  <Select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as LocationAssignment['status'])}
                  >
                    <option value="active">Активний зараз</option>
                    <option value="planned">Заплановано</option>
                    <option value="completed">Завершено</option>
                  </Select>
                </Field>
                <Field label="Примітка">
                  <Input value={formNote} onChange={(e) => setFormNote(e.target.value)} placeholder="Коментар..." />
                </Field>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setAssignOpen(false)}>
                  Скасувати
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  <CheckCircle2 className="h-4 w-4" />
                  Зберегти
                </Button>
              </div>
            </form>
          )}

          {/* Participants list */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                {(
                  [
                    ['active', `Активні зараз (${counts.active})`],
                    ['planned', `Заплановані (${counts.planned})`],
                    ['completed', `Завершені (${counts.completed})`],
                    ['all', `Усі (${counts.all})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={cn(
                      'shrink-0 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                      filter === key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {canEditAssign && !assignOpen && (
                <Button variant="primary" size="sm" onClick={openCreateForm}>
                  <UserPlus className="h-4 w-4" />
                  Призначити співробітника
                </Button>
              )}
            </div>

            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Співробітник</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Період (З — По)</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Дія / роль</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Статус</th>
                    {canEditAssign && <th className="px-3 py-2 sm:px-4 sm:py-2.5 text-right font-medium">Правка</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={canEditAssign ? 5 : 4} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        Немає співробітників в обраній категорії
                      </td>
                    </tr>
                  ) : (
                    filtered.map((p) => (
                      <tr key={p.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          <button
                            type="button"
                            onClick={() => openEmployeeModal(p.employeeId)}
                            className="flex items-center gap-2.5 text-left hover:opacity-80 transition-opacity cursor-pointer group min-w-0"
                          >
                            <Avatar name={p.fullName} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                                {formatShortName(p.fullName)}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{p.roleTitle}</div>
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 tabular-nums text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            <span>
                              {formatDateRu(p.startDate)} — {p.endDate ? formatDateRu(p.endDate) : 'дотепер'}
                            </span>
                          </div>
                          {p.source === 'logs' && (
                            <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">за відмітками</span>
                          )}
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-700 dark:text-slate-300">{p.roleOrAction}</td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          {p.status === 'active' && <StatusTag tone="emerald">Активний зараз</StatusTag>}
                          {p.status === 'planned' && <StatusTag tone="sky">Заплановано</StatusTag>}
                          {p.status === 'completed' && <StatusTag tone="slate">Завершено</StatusTag>}
                        </td>
                        {canEditAssign && (
                          <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                            {p.assignment ? (
                              <div className="inline-flex items-center gap-1">
                                <Button variant="ghost" size="sm" onClick={() => openEditForm(p.assignment!)}>
                                  Змінити
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setDeleteTarget(p.assignment!)}
                                  title="Видалити призначення"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                </Button>
                              </div>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingAssignment(null);
                                  setFormEmpId(p.employeeId);
                                  setFormRoleOrAction(p.roleOrAction);
                                  setFormStartDate(p.startDate);
                                  setFormEndDate('');
                                  setFormStatus('active');
                                  setFormNote('Закріплено з відміток');
                                  setAssignOpen(true);
                                }}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Закріпити
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Assets at this location */}
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Package className="h-4 w-4 text-indigo-500" />
              <span>Майно на локації ({locationAssets.length})</span>
            </div>
            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Найменування / S/N</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Категорія</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Відповідальний</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Статус</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {locationAssets.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                        На цій локації ще не закріплено майно
                      </td>
                    </tr>
                  ) : (
                    locationAssets.map((a) => {
                      const st = ASSET_STATUS_META[a.status] ?? ASSET_STATUS_META.assigned;
                      return (
                        <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                          <td className="px-3 py-2 sm:px-4 sm:py-2.5">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{a.assetName}</div>
                            {a.serialNumber && (
                              <div className="text-[11px] font-mono text-slate-500">{a.serialNumber}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 sm:px-4 sm:py-2.5 text-xs text-slate-600 dark:text-slate-300">
                            {a.category || '—'}
                          </td>
                          <td className="px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                            {a.receivedById || a.employeeId ? (
                              <button
                                type="button"
                                onClick={() => openEmployeeModal(a.receivedById || a.employeeId)}
                                className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left"
                              >
                                {getEmployeeName(a.receivedById || a.employeeId)}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2 sm:px-4 sm:py-2.5">
                            <StatusTag tone={st.tone}>{st.label}</StatusTag>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити призначення?"
        message={
          deleteTarget
            ? `Призначення співробітника ${getEmployeeName(deleteTarget.employeeId)} на цю локацію буде видалено.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteAssignment}
        onCancel={() => setDeleteTarget(null)}
      />
    </Drawer>
  );
}
