import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, MapPin } from 'lucide-react';
import { useApp } from '../core/appContext';
import { DailyLog, Shift } from '../core/types';
import { Button, Field, Input, Modal, Select } from '../core/ui';
import { formatDateRu, formatShortName, nowIso, parseCsvIds, todayIso, uid } from '../core/utils';

export function DailyShiftModal({
  open,
  onDone,
}: {
  open: boolean;
  onDone: () => void;
}) {
  const { db, session, upsertRecord, pushToast } = useApp();
  const today = todayIso();

  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');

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

  const existingShift = useMemo(
    () =>
      db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === session.employeeId && s.date === selectedDate
      ) ?? null,
    [db.Shifts, session.employeeId, selectedDate]
  );

  const existingLog = useMemo(
    () =>
      db.DailyLogs.find(
        (dl) => !dl.isArchived && dl.employeeId === session.employeeId && dl.date === selectedDate
      ) ?? null,
    [db.DailyLogs, session.employeeId, selectedDate]
  );

  const activeAssignment = useMemo(
    () =>
      db.LocationAssignments.find(
        (la) =>
          !la.isArchived &&
          la.employeeId === session.employeeId &&
          la.status !== 'completed' &&
          la.startDate <= selectedDate &&
          (!la.endDate || la.endDate >= selectedDate)
      ) ?? null,
    [db.LocationAssignments, session.employeeId, selectedDate]
  );

  useEffect(() => {
    if (open) {
      setSelectedDate(today);
    }
  }, [open, today]);

  useEffect(() => {
    if (!open) return;
    if (existingShift) {
      const matched = activeActions.find((a) => a.id === existingShift.shiftType);
      setSelectedActionId(matched?.id ?? activeActions[0]?.id ?? existingShift.shiftType);
      setSelectedLocationId(
        existingShift.locationId ?? existingLog?.locationId ?? activeAssignment?.locationId ?? ''
      );
    } else {
      setSelectedActionId(activeActions[0]?.id ?? '');
      setSelectedLocationId(existingLog?.locationId ?? activeAssignment?.locationId ?? '');
    }
  }, [open, selectedDate, existingShift, existingLog, activeAssignment, activeActions]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) {
      pushToast('error', 'Оберіть дату');
      return;
    }
    if (!selectedActionId) {
      pushToast('error', 'Оберіть вид виконуваної дії');
      return;
    }

    const shiftRecord: Shift = existingShift
      ? {
          ...existingShift,
          date: selectedDate,
          shiftType: selectedActionId,
          status: 'confirmed',
          locationId: selectedLocationId,
        }
      : {
          id: uid('sh'),
          employeeId: session.employeeId,
          date: selectedDate,
          shiftType: selectedActionId,
          plannedHours: 8,
          actualHours: 0,
          status: 'confirmed',
          locationId: selectedLocationId,
          note: '',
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
        const logRecord: DailyLog = existingLog
          ? {
              ...existingLog,
              date: selectedDate,
              locationId: selectedLocationId,
              actionId: chosenAction.id,
            }
          : {
              id: uid('dl'),
              date: selectedDate,
              employeeId: session.employeeId,
              locationId: selectedLocationId,
              actionId: chosenAction.id,
              startTime: '09:00',
              endTime: '17:00',
              hours: 8,
              status: 'in_progress',
              comment: '',
              version: 1,
              updatedAt: nowIso(),
              updatedBy: session.email,
              isArchived: false,
            };
        upsertRecord('DailyLogs', logRecord);
      }
    }

    pushToast('success', `Зайнятість на ${formatDateRu(selectedDate)} збережено`);
    onDone();
  };

  return (
    <Modal
      open={open}
      onClose={onDone}
      title="Зайнятість на сьогодні"
      subtitle={formatShortName(session.fullName)}
      size="md"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3 text-xs text-slate-700 dark:text-slate-300">
          <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <span>
            {existingShift
              ? `На ${formatDateRu(selectedDate)} вже є запис. Ви можете підтвердити або змінити локацію та вид дії.`
              : 'Вкажіть дату, за потреби оберіть локацію та вид виконуваної дії — дані одразу відобразяться в графіку та на дашборді.'}
          </span>
        </div>

        <Field label="Дата" required>
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            required
          />
        </Field>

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

        <Field label="Вид виконуваної дії" required>
          <Select
            value={selectedActionId}
            onChange={(e) => setSelectedActionId(e.target.value)}
            required
          >
            <option value="" disabled>
              Оберіть дію...
            </option>
            {activeActions.map((act) => (
              <option key={act.id} value={act.id}>
                {act.name}
              </option>
            ))}
          </Select>
        </Field>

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
