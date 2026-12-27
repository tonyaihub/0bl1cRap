import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, MapPin, Pencil, Trash2 } from 'lucide-react';
import { DailyLog } from '../../core/types';
import { useApp } from '../../core/appContext';
import { canAccessEmployeeByScope } from '../../core/permissions';
import { buildShiftFromDailyLog } from '../../core/shiftSync';
import { Avatar, Button, Card, ConfirmDialog, EmptyState, Field, Input, Select, StatusTag, Textarea } from '../../core/ui';
import { ACTION_COLOR_STYLES, calcHoursBetween, cn, formatDateRu, formatShortName, nowIso, parseCsvIds, todayIso, uid } from '../../core/utils';

export function CheckInView() {
  const { db, session, can, upsertRecord, deleteRecord, pushToast, getEmployeeName, getLocationName, getActionName, openEmployeeModal } = useApp();
  const today = todayIso();
  const perm = can('DailyLogs');
  const allLocIds = useMemo(() => db.Locations.map((l) => l.id), [db.Locations]);

  // Allowed active locations for current employee
  const myLocations = useMemo(() => {
    const allowed = parseCsvIds(session.allowedLocationIds);
    return db.Locations.filter(
      (l) => !l.isArchived && l.status === 'active' && (allowed.includes('*') || allowed.includes(l.id))
    );
  }, [db.Locations, session.allowedLocationIds]);

  const [selectedLocId, setSelectedLocId] = useState<string>(() => myLocations[0]?.id ?? '');
  const activeLocId = myLocations.some((l) => l.id === selectedLocId) ? selectedLocId : myLocations[0]?.id ?? '';

  const availableActions = useMemo(
    () => db.Actions.filter((a) => !a.isArchived && a.isActive),
    [db.Actions]
  );

  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const activeActionId = availableActions.some((a) => a.id === selectedActionId)
    ? selectedActionId
    : availableActions[0]?.id ?? '';

  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [status, setStatus] = useState<DailyLog['status']>('in_progress');
  const [comment, setComment] = useState('');
  const [editingLog, setEditingLog] = useState<DailyLog | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DailyLog | null>(null);
  const [targetEmployeeId, setTargetEmployeeId] = useState<string>(session.employeeId);

  // Supervisor feed filters
  const [feedDate, setFeedDate] = useState(today);
  const [feedLoc, setFeedLoc] = useState('all');
  const [feedAction, setFeedAction] = useState('all');
  const [feedEmp, setFeedEmp] = useState('all');

  const selectedActionObj = db.Actions.find((a) => a.id === activeActionId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLocId || !activeActionId) {
      pushToast('warning', 'Оберіть локацію та дію');
      return;
    }
    if (selectedActionObj?.requiresComment && !comment.trim()) {
      pushToast('warning', `Для дії «${selectedActionObj.name}» потрібен коментар`);
      return;
    }

    const hours = calcHoursBetween(startTime, endTime) || 8;
    const empId = perm.canEdit && targetEmployeeId ? targetEmployeeId : session.employeeId;

    const record: DailyLog = editingLog
      ? {
          ...editingLog,
          locationId: activeLocId,
          actionId: activeActionId,
          startTime,
          endTime,
          hours,
          status,
          comment: comment.trim(),
        }
      : {
          id: uid('dl'),
          date: feedDate || today,
          employeeId: empId,
          locationId: activeLocId,
          actionId: activeActionId,
          startTime,
          endTime,
          hours,
          status,
          comment: comment.trim(),
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };

    const res = upsertRecord('DailyLogs', record);
    if (res.ok) {
      const existingShift = db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === record.employeeId && s.date === record.date
      );
      upsertRecord('Shifts', buildShiftFromDailyLog(record, existingShift, session.email));
      pushToast('success', editingLog ? 'Відмітку оновлено' : 'Відмітку збережено та додано до графіка');
      setComment('');
      setEditingLog(null);
    }
  };

  const myTodayLogs = useMemo(
    () =>
      db.DailyLogs.filter(
        (dl) => !dl.isArchived && dl.date === today && dl.employeeId === session.employeeId
      ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [db.DailyLogs, today, session.employeeId]
  );

  const feedLogs = useMemo(() => {
    return db.DailyLogs.filter((dl) => {
      if (dl.isArchived) return false;
      if (feedDate && dl.date !== feedDate) return false;
      if (feedLoc !== 'all' && dl.locationId !== feedLoc) return false;
      if (feedAction !== 'all' && dl.actionId !== feedAction) return false;
      if (feedEmp !== 'all' && dl.employeeId !== feedEmp) return false;
      const emp = db.Employees.find((e) => e.id === dl.employeeId);
      return canAccessEmployeeByScope(session, perm.scope, dl.employeeId, emp?.allowedLocationIds ?? '', allLocIds);
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [db.DailyLogs, db.Employees, feedDate, feedLoc, feedAction, feedEmp, session, perm.scope, allLocIds]);

  const totalHoursToday = myTodayLogs.reduce((acc, l) => acc + l.hours, 0);

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('DailyLogs', deleteTarget.id);
    if (res.ok) {
      const remainingLogs = db.DailyLogs.filter(
        (dl) =>
          !dl.isArchived &&
          dl.id !== deleteTarget.id &&
          dl.employeeId === deleteTarget.employeeId &&
          dl.date === deleteTarget.date
      ).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      const existingShift = db.Shifts.find(
        (s) =>
          !s.isArchived &&
          s.employeeId === deleteTarget.employeeId &&
          s.date === deleteTarget.date
      );
      if (remainingLogs.length > 0) {
        upsertRecord('Shifts', buildShiftFromDailyLog(remainingLogs[0], existingShift, session.email));
      } else if (
        existingShift &&
        existingShift.shiftType === deleteTarget.actionId &&
        (existingShift.locationId ?? '') === deleteTarget.locationId
      ) {
        deleteRecord('Shifts', existingShift.id);
      }
      pushToast('success', 'Відмітку видалено');
      if (editingLog?.id === deleteTarget.id) {
        setEditingLog(null);
      }
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Сьогодні — {formatDateRu(today)}
        </h1>
        <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
          Швидка відмітка локації та виду робіт. Можна додати кілька записів за один день.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Check-in Form */}
        <Card className="xl:col-span-5 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingLog ? 'Редагування відмітки' : 'Нова відмітка'}
            </h2>
            {editingLog && (
              <Button variant="ghost" size="sm" onClick={() => setEditingLog(null)}>
                Скинути
              </Button>
            )}
          </div>

          {!perm.canCreate && !editingLog ? (
            <EmptyState title="Недостатньо прав" description="Ваша роль не дозволяє створювати щоденні відмітки." />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {perm.canEdit && perm.scope !== 'own' && !editingLog && (
                <Field label="Співробітник">
                  <Select value={targetEmployeeId} onChange={(e) => setTargetEmployeeId(e.target.value)}>
                    {db.Employees.filter((e) => !e.isArchived && e.status !== 'dismissed').map((e) => (
                      <option key={e.id} value={e.id}>
                        {formatShortName(e.fullName)}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}

              <div>
                <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">Локація *</div>
                {myLocations.length === 0 ? (
                  <p className="text-sm text-amber-500">Немає активних доступних локацій.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {myLocations.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => setSelectedLocId(loc.id)}
                        className={cn(
                          'flex items-start gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer min-h-[44px]',
                          activeLocId === loc.id
                            ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                        )}
                      >
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{loc.name}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-300">Дія / вид робіт *</div>
                <div className="flex flex-wrap gap-2">
                  {availableActions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => setSelectedActionId(act.id)}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer min-h-[40px]',
                        activeActionId === act.id
                          ? ACTION_COLOR_STYLES[act.color] ?? ACTION_COLOR_STYLES.indigo
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      )}
                    >
                      {act.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <Field label="Початок">
                  <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </Field>
                <Field label="Закінчення">
                  <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </Field>
                <Field label="Годин">
                  <div className="flex min-h-11 items-center rounded-xl border border-slate-300 dark:border-slate-700/70 bg-white dark:bg-slate-950/60 px-3 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 sm:min-h-10">
                    {calcHoursBetween(startTime, endTime)} год
                  </div>
                </Field>
              </div>

              <Field label="Статус">
                <Select value={status} onChange={(e) => setStatus(e.target.value as DailyLog['status'])}>
                  <option value="in_progress">У процесі</option>
                  <option value="completed">Завершено</option>
                </Select>
              </Field>

              <Field
                label="Коментар / примітка"
                required={selectedActionObj?.requiresComment}
                hint={selectedActionObj?.requiresComment ? "Для обраної дії коментар обов'язковий" : undefined}
              >
                <Textarea
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Результат, номер партії, примітка..."
                />
              </Field>

              <Button type="submit" variant="primary" className="w-full min-h-[44px]">
                <CheckCircle2 className="h-4 w-4" />
                {editingLog ? 'Зберегти зміни' : 'Відмітити / Зберегти'}
              </Button>
            </form>
          )}
        </Card>

        {/* Right side: My today + Supervisor live feed */}
        <div className="xl:col-span-7 space-y-6">
          <Card className="p-3 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Мої дії за сьогодні</h2>
              <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                Разом: {totalHoursToday.toFixed(1)} год ({myTodayLogs.length})
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {myTodayLogs.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">Сьогодні у вас ще немає відміток.</p>
              ) : (
                myTodayLogs.map((dl) => (
                  <div
                    key={dl.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2 sm:px-4 sm:py-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {getLocationName(dl.locationId)} · {getActionName(dl.actionId)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        <span>
                          {dl.startTime} — {dl.endTime} ({dl.hours} год)
                        </span>
                        {dl.comment && <span>· {dl.comment}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {dl.status === 'completed' ? (
                        <StatusTag tone="emerald">Завершено</StatusTag>
                      ) : (
                        <StatusTag tone="sky">У процесі</StatusTag>
                      )}
                      {perm.canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingLog(dl);
                            setSelectedLocId(dl.locationId);
                            setSelectedActionId(dl.actionId);
                            setStartTime(dl.startTime);
                            setEndTime(dl.endTime);
                            setStatus(dl.status);
                            setComment(dl.comment);
                          }}
                          title="Редагувати"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {(perm.canArchive || dl.employeeId === session.employeeId) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(dl)}
                          title="Видалити"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Supervisor feed */}
          <Card className="p-3 space-y-3 sm:p-5 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Зведена стрічка відміток ({feedLogs.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Хто, на якій локації та яку дію виконує
                </p>
              </div>
              <Input
                type="date"
                value={feedDate}
                onChange={(e) => setFeedDate(e.target.value)}
                className="w-full sm:w-40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Select value={feedLoc} onChange={(e) => setFeedLoc(e.target.value)}>
                <option value="all">Усі локації</option>
                {db.Locations.filter((l) => !l.isArchived).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
              <Select value={feedAction} onChange={(e) => setFeedAction(e.target.value)}>
                <option value="all">Усі дії</option>
                {db.Actions.filter((a) => !a.isArchived).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
              <Select value={feedEmp} onChange={(e) => setFeedEmp(e.target.value)}>
                <option value="all">Усі співробітники</option>
                {db.Employees.filter((e) => !e.isArchived).map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatShortName(e.fullName)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Співробітник</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Локація / дія</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Час</th>
                    <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Статус</th>
                    {(perm.canEdit || perm.canArchive) && <th className="px-3 py-2 sm:px-4 sm:py-2.5 text-right font-medium">Дії</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {feedLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        Немає відміток за обрану дату
                      </td>
                    </tr>
                  ) : (
                    feedLogs.map((dl) => (
                      <tr key={dl.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          <button
                            type="button"
                            onClick={() => openEmployeeModal(dl.employeeId)}
                            className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
                          >
                            <Avatar name={getEmployeeName(dl.employeeId)} size="sm" />
                            <span className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                              {getEmployeeName(dl.employeeId)}
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{getLocationName(dl.locationId)}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {getActionName(dl.actionId)}
                            {dl.comment ? ` · ${dl.comment}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {dl.startTime}–{dl.endTime} ({dl.hours} год)
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          {dl.status === 'completed' ? (
                            <StatusTag tone="emerald">Завершено</StatusTag>
                          ) : (
                            <StatusTag tone="sky">У процесі</StatusTag>
                          )}
                        </td>
                        {(perm.canEdit || perm.canArchive) && (
                          <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {perm.canEdit && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setEditingLog(dl);
                                    setSelectedLocId(dl.locationId);
                                    setSelectedActionId(dl.actionId);
                                    setStartTime(dl.startTime);
                                    setEndTime(dl.endTime);
                                    setStatus(dl.status);
                                    setComment(dl.comment);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {perm.canArchive && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setDeleteTarget(dl)}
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
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити відмітку?"
        message={
          deleteTarget
            ? `Відмітку ${getEmployeeName(deleteTarget.employeeId)} (${getLocationName(deleteTarget.locationId)} · ${getActionName(deleteTarget.actionId)}, ${deleteTarget.startTime}–${deleteTarget.endTime}) буде видалено.`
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
