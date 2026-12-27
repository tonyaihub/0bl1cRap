import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck2, MapPin } from 'lucide-react';
import { useApp } from '../core/appContext';
import { DailyLog, Shift } from '../core/types';
import { getLatestDailyLogsByEmpDate } from '../core/shiftSync';
import { Button, Field, Input, Modal, Select } from '../core/ui';
import { addDaysIso, formatDateRu, formatShortName, nowIso, parseCsvIds, todayIso, uid } from '../core/utils';

function formatNameWithInitial(fullName: string | undefined | null): string {
  if (!fullName) return '—';
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0];
  const surname = parts[0];
  const name = parts[1];
  return `${name} ${surname[0].toUpperCase()}.`;
}

export function DailyShiftModal({
  open,
  onDone,
}: {
  open: boolean;
  onDone: () => void;
}) {
  const { db, session, isAdmin, upsertRecord, batchUpsertRecords, pushToast } = useApp();
  const today = todayIso();

  const activeEmployees = useMemo(
    () => db.Employees.filter((e) => !e.isArchived && e.status !== 'dismissed'),
    [db.Employees]
  );

  const hasOwnEmployee = useMemo(
    () => db.Employees.some((e) => !e.isArchived && e.id === session.employeeId),
    [db.Employees, session.employeeId]
  );

  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const targetEmployeeId = hasOwnEmployee
    ? session.employeeId
    : isAdmin && selectedEmpId && activeEmployees.some((e) => e.id === selectedEmpId)
      ? selectedEmpId
      : isAdmin && activeEmployees.length > 0
        ? activeEmployees[0].id
        : session.employeeId;

  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [endDate, setEndDate] = useState<string>('');
  const [selectedActionId, setSelectedActionId] = useState<string>('');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const initKeyRef = useRef<string>('');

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

  const targetEmployee = useMemo(
    () => db.Employees.find((e) => e.id === targetEmployeeId) ?? null,
    [db.Employees, targetEmployeeId]
  );

  const latestLogsMap = useMemo(() => getLatestDailyLogsByEmpDate(db.DailyLogs), [db.DailyLogs]);

  const existingShift = useMemo(
    () =>
      db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === targetEmployeeId && s.date === selectedDate
      ) ?? null,
    [db.Shifts, targetEmployeeId, selectedDate]
  );

  const existingLog = useMemo(
    () => latestLogsMap.get(`${targetEmployeeId}__${selectedDate}`) ?? null,
    [latestLogsMap, targetEmployeeId, selectedDate]
  );

  const activeAssignment = useMemo(
    () =>
      db.LocationAssignments.find(
        (la) =>
          !la.isArchived &&
          la.employeeId === targetEmployeeId &&
          la.status !== 'completed' &&
          la.startDate <= selectedDate &&
          (!la.endDate || la.endDate >= selectedDate)
      ) ?? null,
    [db.LocationAssignments, targetEmployeeId, selectedDate]
  );

  useEffect(() => {
    if (open) {
      setSelectedDate(today);
      setEndDate('');
      initKeyRef.current = '';
    }
  }, [open, today]);

  useEffect(() => {
    if (!open) return;
    const key = `${targetEmployeeId}__${selectedDate}`;
    if (initKeyRef.current === key) {
      if (!selectedActionId && activeActions.length > 0) {
        setSelectedActionId(activeActions[0].id);
      }
      return;
    }
    if (!existingShift && !existingLog && activeActions.length === 0) {
      return;
    }
    initKeyRef.current = key;
    if (existingShift) {
      const matched = activeActions.find((a) => a.id === existingShift.shiftType);
      setSelectedActionId(matched?.id ?? activeActions[0]?.id ?? existingShift.shiftType);
      setSelectedLocationId(
        existingShift.locationId ?? existingLog?.locationId ?? activeAssignment?.locationId ?? ''
      );
    } else if (existingLog) {
      const matched = activeActions.find((a) => a.id === existingLog.actionId);
      setSelectedActionId(matched?.id ?? activeActions[0]?.id ?? existingLog.actionId);
      setSelectedLocationId(existingLog.locationId ?? activeAssignment?.locationId ?? '');
    } else {
      setSelectedActionId(activeActions[0]?.id ?? '');
      setSelectedLocationId(activeAssignment?.locationId ?? '');
    }
  }, [open, targetEmployeeId, selectedDate, existingShift, existingLog, activeAssignment, activeActions, selectedActionId]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) {
      pushToast('error', 'Оберіть дату початку');
      return;
    }
    if (!selectedActionId) {
      pushToast('error', 'Оберіть вид виконуваної дії');
      return;
    }
    if (endDate && endDate < selectedDate) {
      pushToast('error', 'Дата закінчення не може бути раніше дати початку');
      return;
    }

    const dates: string[] = [];
    const targetEnd = endDate && endDate >= selectedDate ? endDate : selectedDate;
    let cursor = selectedDate;
    let guard = 0;
    while (cursor <= targetEnd && guard < 366) {
      dates.push(cursor);
      cursor = addDaysIso(cursor, 1);
      guard += 1;
    }

    const shiftRecords: Shift[] = dates.map((d) => {
      const existing = db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === targetEmployeeId && s.date === d
      );
      return existing
        ? {
            ...existing,
            date: d,
            shiftType: selectedActionId,
            status: 'confirmed',
            locationId: selectedLocationId,
          }
        : {
            id: uid('sh'),
            employeeId: targetEmployeeId,
            date: d,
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
    });

    const res =
      shiftRecords.length === 1
        ? upsertRecord('Shifts', shiftRecords[0])
        : batchUpsertRecords('Shifts', shiftRecords);
    if (!res.ok) return;

    if (selectedLocationId) {
      const chosenAction =
        db.Actions.find((a) => a.id === selectedActionId) ??
        activeActions[0] ??
        db.Actions.find((a) => !a.isArchived);

      if (chosenAction) {
        const logRecords: DailyLog[] = dates.map((d) => {
          const existing = latestLogsMap.get(`${targetEmployeeId}__${d}`);
          return existing
            ? {
                ...existing,
                date: d,
                locationId: selectedLocationId,
                actionId: chosenAction.id,
              }
            : {
                id: uid('dl'),
                date: d,
                employeeId: targetEmployeeId,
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
        });
        if (logRecords.length === 1) {
          upsertRecord('DailyLogs', logRecords[0]);
        } else {
          batchUpsertRecords('DailyLogs', logRecords);
        }
      }
    }

    pushToast(
      'success',
      dates.length === 1
        ? `Зайнятість на ${formatDateRu(selectedDate)} збережено`
        : `Зайнятість з ${formatDateRu(selectedDate)} по ${formatDateRu(targetEnd)} збережено (${dates.length} дн.)`
    );
    onDone();
  };

  return (
    <Modal
      open={open}
      onClose={onDone}
      title={
        <span className="flex flex-wrap items-baseline gap-2">
          <span className="truncate">
            {formatNameWithInitial(targetEmployee?.fullName ?? session.fullName)}
          </span>
          {targetEmployee?.callsign?.trim() && (
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              [ {targetEmployee.callsign.trim()} ]
            </span>
          )}
        </span>
      }
      size="md"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Зайнятість на сьогодні
        </div>

        {!hasOwnEmployee && isAdmin && activeEmployees.length > 0 && (
          <Field label="Співробітник" required>
            <Select
              value={targetEmployeeId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              required
            >
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {formatShortName(emp.fullName)}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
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

          <Field label="Локація">
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Select
                value={selectedLocationId}
                onChange={(e) => setSelectedLocationId(e.target.value)}
                className="pl-9"
              >
                <option value="">Не вказувати</option>
                {availableLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Дата початку" required>
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedDate(next);
                if (endDate && next && endDate < next) {
                  setEndDate('');
                }
              }}
              required
            />
          </Field>
          <Field label="Дата закінчення">
            <Input
              type="date"
              min={selectedDate || undefined}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3 text-xs text-slate-700 dark:text-slate-300">
          <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
          <span>
            {existingShift
              ? `На ${formatDateRu(selectedDate)} вже є запис. Ви можете підтвердити або змінити локацію та вид дії.`
              : 'Вкажіть дату, за потреби оберіть локацію та вид виконуваної дії — дані одразу відобразяться в графіку та на дашборді.'}
          </span>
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
