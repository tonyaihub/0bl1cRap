import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, MapPin } from 'lucide-react';
import { useApp } from '../core/appContext';
import { DailyLog, Shift } from '../core/types';
import { Button, Field, Input, Modal, Select, Textarea } from '../core/ui';
import { ACTION_COLOR_STYLES, cn, formatDateRu, formatShortName, nowIso, parseCsvIds, todayIso, uid } from '../core/utils';

export function DailyShiftModal({
  open,
  onDone,
}: {
  open: boolean;
  onDone: () => void;
}) {
  const { db, session, upsertRecord, pushToast } = useApp();
  const today = todayIso();

  const activeActions = useMemo(
    () => db.Actions.filter((a) => !a.isArchived && a.isActive),
    [db.Actions]
  );

  const availableLocations = useMemo(() => {
    const allowed = parseCsvIds(session.allowedLocationIds);
    return db.Locations.filter((l) => {
      if (l.isArchived || l.status !== 'active') return false;
      if (allowed.includes('*') || allowed.length === 0) return true;
      return allowed.includes(l.id);
    });
  }, [db.Locations, session.allowedLocationIds]);

  const existingToday = useMemo(
    () =>
      db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === session.employeeId && s.date === today
      ) ?? null,
    [db.Shifts, session.employeeId, today]
  );

  const existingLogToday = useMemo(
    () =>
      db.DailyLogs.find(
        (dl) => !dl.isArchived && dl.employeeId === session.employeeId && dl.date === today
      ) ?? null,
    [db.DailyLogs, session.employeeId, today]
  );

  const activeAssignmentToday = useMemo(
    () =>
      db.LocationAssignments.find(
        (la) =>
          !la.isArchived &&
          la.employeeId === session.employeeId &&
          la.status !== 'completed' &&
          la.startDate <= today &&
          (!la.endDate || la.endDate >= today)
      ) ?? null,
    [db.LocationAssignments, session.employeeId, today]
  );

  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const [plannedHours, setPlannedHours] = useState<number>(8);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (existingToday) {
      const matched = activeActions.find((a) => a.id === existingToday.shiftType);
      setSelectedActionId(matched?.id ?? activeActions[0]?.id ?? existingToday.shiftType);
      setPlannedHours(existingToday.plannedHours);
      setNote(existingToday.note);
    } else {
      const first = activeActions[0];
      setSelectedActionId(first?.id ?? '');
      setPlannedHours(8);
      setNote('');
    }
    setSelectedLocationId(
      existingLogToday?.locationId ??
        activeAssignmentToday?.locationId ??
        availableLocations[0]?.id ??
        ''
    );
  }, [open, existingToday, existingLogToday, activeAssignmentToday, availableLocations, activeActions]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const hours = Math.max(0, Math.min(24, Number(plannedHours) || 0));

    const shiftRecord: Shift = existingToday
      ? {
          ...existingToday,
          shiftType: selectedActionId,
          plannedHours: hours,
          status: 'confirmed',
          locationId: selectedLocationId,
          note,
        }
      : {
          id: uid('sh'),
          employeeId: session.employeeId,
          date: today,
          shiftType: selectedActionId,
          plannedHours: hours,
          actualHours: 0,
          status: 'confirmed',
          locationId: selectedLocationId,
          note,
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };

    const res = upsertRecord('Shifts', shiftRecord);
    if (!res.ok) return;

    if (selectedLocationId) {
      const chosenAction =
        db.Actions.find((a) => a.id === selectedActionId) ??
        activeActions[0] ??
        db.Actions.find((a) => !a.isArchived);

      if (chosenAction) {
        const logRecord: DailyLog = existingLogToday
          ? {
              ...existingLogToday,
              locationId: selectedLocationId,
              actionId: chosenAction.id,
              hours: hours || existingLogToday.hours,
              comment: note || existingLogToday.comment,
            }
          : {
              id: uid('dl'),
              date: today,
              employeeId: session.employeeId,
              locationId: selectedLocationId,
              actionId: chosenAction.id,
              startTime: '09:00',
              endTime: '17:00',
              hours,
              status: 'in_progress',
              comment: note,
              version: 1,
              updatedAt: nowIso(),
              updatedBy: session.email,
              isArchived: false,
            };
        upsertRecord('DailyLogs', logRecord);
      }
    }

    pushToast('success', 'Зайнятість та локацію на сьогодні збережено');
    onDone();
  };

  return (
    <Modal
      open={open}
      onClose={onDone}
      title="Зайнятість на сьогодні"
      subtitle={`${formatDateRu(today)} · ${formatShortName(session.fullName)}`}
      size="md"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3 text-xs text-slate-700 dark:text-slate-300">
          <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <span>
            {existingToday
              ? 'На сьогодні вже є запис. Ви можете підтвердити або змінити вид робіт та локацію.'
              : 'Оберіть дію / вид робіт та локацію на сьогодні — дані одразу відобразяться в графіку та на дашборді.'}
          </span>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Дія / Вид робіт</div>
          <div className="flex flex-wrap gap-2">
            {activeActions.map((act) => {
              const selected = selectedActionId === act.id;
              const cls = ACTION_COLOR_STYLES[act.color] ?? ACTION_COLOR_STYLES.slate;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setSelectedActionId(act.id)}
                  className={cn(
                    'rounded-md border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer whitespace-nowrap',
                    selected
                      ? cn(cls, 'ring-2 ring-indigo-500/60 font-semibold')
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  )}
                >
                  {act.name}
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Локація">
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Select
              value={selectedLocationId}
              onChange={(e) => setSelectedLocationId(e.target.value)}
              className="pl-9"
            >
              <option value="">Без локації</option>
              {availableLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </Select>
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Тривалість (год)">
            <Input
              type="number"
              min={0}
              max={24}
              step={0.5}
              value={plannedHours}
              onChange={(e) => setPlannedHours(Number(e.target.value))}
            />
          </Field>
          <Field label="Примітка">
            <Textarea
              rows={1}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Коментар (необов'язково)"
            />
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onDone}>
            Пізніше
          </Button>
          <Button type="submit" variant="primary">
            Зберегти в графіку
          </Button>
        </div>
      </form>
    </Modal>
  );
}
