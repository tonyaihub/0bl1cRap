import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MapPin, Plus, Trash2 } from 'lucide-react';
import { Shift } from '../../core/types';
import { useApp } from '../../core/appContext';
import { canAccessEmployeeByScope } from '../../core/permissions';
import { getShiftDefinitions } from '../../core/shiftTypes';
import { getLatestDailyLogsByEmpDate, mergeShiftsWithDailyLogs, ScheduleShift } from '../../core/shiftSync';
import { Avatar, Button, Card, ConfirmDialog, Field, Input, Modal, Select, Textarea } from '../../core/ui';
import { ACTION_COLOR_STYLES, addDaysIso, cn, formatDateRu, formatShortName, nowIso, todayIso, uid } from '../../core/utils';

type TimelineScale = 'month' | 'quarter' | 'year';

function parseIsoMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

function diffDays(fromIso: string, toIso: string): number {
  return Math.round((parseIsoMs(toIso) - parseIsoMs(fromIso)) / 86400000);
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  if (!startIso || !endIso) return 0;
  const diff = diffDays(startIso, endIso);
  return diff >= 0 ? diff + 1 : 0;
}

function formatShortDateRu(iso: string): string {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}`;
}

function getMonthShortRu(year: number, monthIdx: number): string {
  const d = new Date(year, monthIdx, 1);
  return d.toLocaleDateString('uk-UA', { month: 'short' }).replace('.', '');
}

function getMonthLongRu(year: number, monthIdx: number): string {
  const d = new Date(year, monthIdx, 1);
  const label = d.toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function getWeekdayShortRu(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('uk-UA', { weekday: 'short' });
}

function getWindowRange(anchorIso: string, scale: TimelineScale): { start: string; end: string; title: string } {
  const [y, m] = anchorIso.slice(0, 10).split('-').map(Number);
  if (scale === 'month') {
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { start, end, title: getMonthLongRu(y, m - 1) };
  }
  if (scale === 'quarter') {
    const qStartIdx = Math.floor((m - 1) / 3) * 3;
    const qNum = qStartIdx / 3 + 1;
    const start = `${y}-${String(qStartIdx + 1).padStart(2, '0')}-01`;
    const endMonth = qStartIdx + 3;
    const lastDay = new Date(y, endMonth, 0).getDate();
    const end = `${y}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { start, end, title: `${qNum} квартал ${y}` };
  }
  return {
    start: `${y}-01-01`,
    end: `${y}-12-31`,
    title: `${y} рік`,
  };
}

function shiftAnchor(anchorIso: string, scale: TimelineScale, dir: -1 | 1): string {
  const [y, m] = anchorIso.slice(0, 10).split('-').map(Number);
  const deltaMonths = scale === 'month' ? dir : scale === 'quarter' ? dir * 3 : dir * 12;
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-01`;
}

export function ShiftsView() {
  const {
    db,
    session,
    can,
    upsertRecord,
    batchUpsertRecords,
    deleteRecord,
    pushToast,
    getEmployeeName,
    getLocationName,
    openEmployeeModal,
    focusedShiftEmployeeId,
    clearFocusedShiftEmployee,
  } = useApp();
  const perm = can('Shifts');
  const today = todayIso();
  const allLocIds = useMemo(() => db.Locations.map((l) => l.id), [db.Locations]);

  const [scale, setScale] = useState<TimelineScale>('month');
  const [anchorDate, setAnchorDate] = useState<string>(today);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<ScheduleShift> | null>(null);
  const [endDate, setEndDate] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<ScheduleShift | null>(null);
  const [scrollToTodayNonce, setScrollToTodayNonce] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stickyHeaderRef = useRef<HTMLTableCellElement | null>(null);
  const todayHeaderRef = useRef<HTMLTableCellElement | null>(null);
  const stickyTimelineHeaderRef = useRef<HTMLDivElement | null>(null);
  const timelineHeaderTrackRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledNonceRef = useRef(0);

  const windowInfo = useMemo(() => {
    const range = getWindowRange(anchorDate, scale);
    const totalDays = diffDaysInclusive(range.start, range.end);
    const todayOffset = diffDays(range.start, today);
    const todayInRange = todayOffset >= 0 && todayOffset < totalDays;
    const todayPct = todayInRange ? ((todayOffset + 0.5) / totalDays) * 100 : null;

    const months: Array<{ label: string; leftPct: number; widthPct: number }> = [];
    const days: Array<{ iso: string; dayNum: number; weekday: string; isWeekend: boolean; isToday: boolean }> = [];

    if (scale === 'month') {
      for (let i = 0; i < totalDays; i++) {
        const iso = addDaysIso(range.start, i);
        const [y, m, d] = iso.split('-').map(Number);
        const dow = new Date(y, m - 1, d).getDay();
        days.push({
          iso,
          dayNum: d,
          weekday: getWeekdayShortRu(iso),
          isWeekend: dow === 0 || dow === 6,
          isToday: iso === today,
        });
      }
    } else {
      const [sy, sm] = range.start.split('-').map(Number);
      const count = scale === 'quarter' ? 3 : 12;
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const dt = new Date(sy, sm - 1 + i, 1);
        const dim = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
        months.push({
          label: getMonthShortRu(dt.getFullYear(), dt.getMonth()),
          leftPct: (cursor / totalDays) * 100,
          widthPct: (dim / totalDays) * 100,
        });
        cursor += dim;
      }
    }

    return { ...range, totalDays, todayPct, months, days };
  }, [anchorDate, scale, today]);

  const handleGoToday = () => {
    setAnchorDate(today);
    setScrollToTodayNonce((n) => n + 1);
  };

  useEffect(() => {
    if (scrollToTodayNonce === 0) return;
    if (lastScrolledNonceRef.current === scrollToTodayNonce) return;
    if (windowInfo.todayPct === null) return;

    const rafId = window.requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      if (scale === 'month') {
        const th = todayHeaderRef.current;
        if (!th) return;
        const stickyWidth = stickyHeaderRef.current?.offsetWidth ?? 0;
        const visibleWidth = container.clientWidth - stickyWidth;
        const targetLeft = th.offsetLeft - stickyWidth - Math.max(0, (visibleWidth - th.offsetWidth) / 2);
        container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
      } else {
        const track = timelineHeaderTrackRef.current;
        if (!track) return;
        const stickyWidth = stickyTimelineHeaderRef.current?.offsetWidth ?? 0;
        const todayX = (windowInfo.todayPct! / 100) * track.offsetWidth;
        const visibleWidth = container.clientWidth - stickyWidth;
        const targetLeft = todayX - Math.max(0, visibleWidth / 2);
        container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
      }

      lastScrolledNonceRef.current = scrollToTodayNonce;
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [scrollToTodayNonce, scale, windowInfo.start, windowInfo.todayPct]);

  const shiftDefs = useMemo(() => getShiftDefinitions(db.Dictionaries), [db.Dictionaries]);

  const activeActions = useMemo(
    () => db.Actions.filter((a) => !a.isArchived && a.isActive),
    [db.Actions]
  );

  const getShiftMeta = (key: string) => {
    const action = db.Actions.find((a) => !a.isArchived && (a.id === key || a.name === key));
    if (action) {
      return {
        key: action.id,
        label: action.name,
        cls: ACTION_COLOR_STYLES[action.color] ?? ACTION_COLOR_STYLES.slate,
        defaultHours: 8,
        isActive: action.isActive,
      };
    }
    return (
      shiftDefs.find((d) => d.key === key) ?? {
        key,
        label: key,
        cls: ACTION_COLOR_STYLES.slate,
        defaultHours: 8,
        isActive: true,
      }
    );
  };

  const visibleEmployees = useMemo(() => {
    const list = db.Employees.filter(
      (e) =>
        !e.isArchived &&
        e.status !== 'dismissed' &&
        (!focusedShiftEmployeeId || e.id === focusedShiftEmployeeId) &&
        canAccessEmployeeByScope(session, perm.scope, e.id, e.allowedLocationIds, allLocIds)
    );
    list.sort((a, b) => {
      if (a.id === session.employeeId && b.id !== session.employeeId) return -1;
      if (b.id === session.employeeId && a.id !== session.employeeId) return 1;
      return 0;
    });
    return list;
  }, [db.Employees, session, perm.scope, allLocIds, focusedShiftEmployeeId]);

  const mergedShifts = useMemo(
    () => mergeShiftsWithDailyLogs(db.Shifts, db.DailyLogs),
    [db.Shifts, db.DailyLogs]
  );

  const shiftMap = useMemo(() => {
    const m = new Map<string, ScheduleShift>();
    for (const s of mergedShifts) {
      m.set(`${s.employeeId}__${s.date}`, s);
    }
    return m;
  }, [mergedShifts]);

  const dailyLogLocMap = useMemo(() => {
    const m = new Map<string, string>();
    const latestLogs = getLatestDailyLogsByEmpDate(db.DailyLogs);
    for (const [key, dl] of latestLogs.entries()) {
      if (dl.locationId) {
        m.set(key, dl.locationId);
      }
    }
    return m;
  }, [db.DailyLogs]);

  const resolveLocationId = (employeeId: string, date: string, shift?: Shift): string => {
    if (shift?.locationId) return shift.locationId;
    const fromLog = dailyLogLocMap.get(`${employeeId}__${date}`);
    if (fromLog) return fromLog;
    if (shift && (shift.shiftType === 'vacation' || shift.shiftType === 'sick' || shift.shiftType === 'day_off')) {
      return '';
    }
    const assign = db.LocationAssignments.find(
      (la) =>
        !la.isArchived &&
        la.employeeId === employeeId &&
        la.status !== 'completed' &&
        la.startDate <= date &&
        (!la.endDate || la.endDate >= date)
    );
    return assign?.locationId ?? '';
  };

  const activeLocations = useMemo(
    () => db.Locations.filter((l) => !l.isArchived && l.status === 'active'),
    [db.Locations]
  );

  const shiftsInWindowByEmp = useMemo(() => {
    const empSet = new Set(visibleEmployees.map((e) => e.id));
    const map = new Map<string, ScheduleShift[]>();
    for (const s of mergedShifts) {
      if (!empSet.has(s.employeeId)) continue;
      if (s.date < windowInfo.start || s.date > windowInfo.end) continue;
      const list = map.get(s.employeeId) ?? [];
      list.push(s);
      map.set(s.employeeId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.date.localeCompare(b.date));
    }
    return map;
  }, [mergedShifts, visibleEmployees, windowInfo.start, windowInfo.end]);

  const openCell = (employeeId: string, date: string) => {
    if (!perm.canCreate && !perm.canEdit) return;
    const existing = shiftMap.get(`${employeeId}__${date}`);
    const defaultAction = activeActions[0] ?? db.Actions.find((a) => !a.isArchived);
    setEditing(
      existing
        ? {
            ...existing,
            id: existing.sourceDailyLogId ? undefined : existing.id,
            sourceDailyLogId: existing.sourceDailyLogId,
            locationId: resolveLocationId(employeeId, date, existing),
          }
        : {
            employeeId,
            date,
            shiftType: defaultAction?.id ?? 'day',
            plannedHours: 8,
            actualHours: 0,
            status: 'planned',
            locationId: resolveLocationId(employeeId, date),
            note: '',
          }
    );
    setEndDate('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.employeeId || !editing?.date) return;
    if (endDate && endDate < editing.date) {
      pushToast('error', 'Дата закінчення не може бути раніше дати початку');
      return;
    }

    const targetEnd = endDate && endDate >= editing.date ? endDate : editing.date;
    if (targetEnd === editing.date) {
      const existing = editing.id ? db.Shifts.find((s) => s.id === editing.id) : null;
      const record: Shift = existing
        ? {
            ...existing,
            employeeId: editing.employeeId,
            date: editing.date,
            shiftType: editing.shiftType ?? 'day',
            plannedHours: Number(editing.plannedHours ?? 0),
            actualHours: Number(editing.actualHours ?? 0),
            status: editing.status ?? 'planned',
            locationId: editing.locationId ?? '',
            note: editing.note ?? '',
          }
        : {
            id: uid('sh'),
            employeeId: editing.employeeId,
            date: editing.date,
            shiftType: editing.shiftType ?? 'day',
            plannedHours: Number(editing.plannedHours ?? 8),
            actualHours: Number(editing.actualHours ?? 0),
            status: editing.status ?? 'planned',
            locationId: editing.locationId ?? '',
            note: editing.note ?? '',
            version: 1,
            updatedAt: nowIso(),
            updatedBy: session.email,
            isArchived: false,
          };
      const res = upsertRecord('Shifts', record);
      if (res.ok) {
        pushToast('success', 'Зайнятість збережено');
        setModalOpen(false);
      }
      return;
    }

    const records: Shift[] = [];
    let cursor = editing.date;
    let guard = 0;
    while (cursor <= targetEnd && guard < 366) {
      const existing = db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === editing.employeeId && s.date === cursor
      );
      records.push(
        existing
          ? {
              ...existing,
              shiftType: editing.shiftType ?? existing.shiftType ?? 'day',
              plannedHours: Number(editing.plannedHours ?? existing.plannedHours ?? 8),
              actualHours: Number(editing.actualHours ?? existing.actualHours ?? 0),
              status: editing.status ?? existing.status ?? 'planned',
              locationId: editing.locationId ?? '',
              note: editing.note ?? '',
            }
          : {
              id: uid('sh'),
              employeeId: editing.employeeId,
              date: cursor,
              shiftType: editing.shiftType ?? 'day',
              plannedHours: Number(editing.plannedHours ?? 8),
              actualHours: Number(editing.actualHours ?? 0),
              status: editing.status ?? 'planned',
              locationId: editing.locationId ?? '',
              note: editing.note ?? '',
              version: 1,
              updatedAt: nowIso(),
              updatedBy: session.email,
              isArchived: false,
            }
      );
      cursor = addDaysIso(cursor, 1);
      guard += 1;
    }
    const res = batchUpsertRecords('Shifts', records);
    if (res.ok) {
      pushToast('success', `Зайнятість збережено (${records.length} дн.)`);
      setModalOpen(false);
    }
  };

  const confirmDeleteShift = () => {
    if (!deleteTarget) return;
    if (deleteTarget.sourceDailyLogId) {
      const res = deleteRecord('DailyLogs', deleteTarget.sourceDailyLogId);
      if (res.ok) {
        pushToast('success', 'Запис зайнятості видалено');
      }
    } else {
      const res = deleteRecord('Shifts', deleteTarget.id);
      if (res.ok) {
        pushToast('success', 'Запис зайнятості видалено');
      }
    }
    setDeleteTarget(null);
  };

  const buildTimelineSegments = (empId: string) => {
    const list = shiftsInWindowByEmp.get(empId) ?? [];
    const segments: Array<{
      id: string;
      shiftType: string;
      locationId: string;
      startDate: string;
      endDate: string;
      daysCount: number;
    }> = [];

    for (const s of list) {
      const locId = resolveLocationId(empId, s.date, s);
      const prev = segments[segments.length - 1];
      const isConsecutive = prev && addDaysIso(prev.endDate, 1) === s.date;
      if (isConsecutive && prev.shiftType === s.shiftType && prev.locationId === locId) {
        prev.endDate = s.date;
        prev.daysCount += 1;
      } else {
        segments.push({
          id: s.id,
          shiftType: s.shiftType,
          locationId: locId,
          startDate: s.date,
          endDate: s.date,
          daysCount: 1,
        });
      }
    }

    return segments;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {focusedShiftEmployeeId ? `Графік — ${getEmployeeName(focusedShiftEmployeeId)}` : 'Графік'}
          </h1>
          {focusedShiftEmployeeId && (
            <Button variant="secondary" size="sm" onClick={clearFocusedShiftEmployee}>
              Показати всіх
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {perm.canCreate && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => openCell(visibleEmployees[0]?.id ?? '', today)}
            >
              <Plus className="h-4 w-4" />
              Додати зайнятість
            </Button>
          )}
        </div>
      </div>

      {/* Calendar Card */}
      <Card className="overflow-hidden">
        {/* Toolbar matching VacationsView */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAnchorDate(shiftAnchor(anchorDate, scale, -1))}
              aria-label="Попередній період"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[140px] text-center text-sm font-bold text-slate-900 dark:text-slate-100">
              {windowInfo.title}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAnchorDate(shiftAnchor(anchorDate, scale, 1))}
              aria-label="Наступний період"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={handleGoToday}>
              Сьогодні
            </Button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(
              [
                ['month', 'Місяць'],
                ['quarter', 'Квартал'],
                ['year', 'Рік'],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  scale === s
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Calendar Body */}
        {scale === 'month' ? (
          <div ref={scrollContainerRef} className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th
                    ref={stickyHeaderRef}
                    className="sticky left-0 z-20 min-w-[220px] bg-slate-50 dark:bg-slate-800 px-4 py-3 font-medium border-r border-slate-200 dark:border-slate-800"
                  >
                    Співробітник
                  </th>
                  {windowInfo.days.map((d) => (
                    <th
                      key={d.iso}
                      ref={d.isToday ? todayHeaderRef : undefined}
                      className={cn(
                        'min-w-[132px] px-2 py-2.5 text-center font-medium tabular-nums border-r border-slate-200/60 dark:border-slate-800/60',
                        d.isWeekend && 'bg-slate-200/40 dark:bg-slate-900/50',
                        d.isToday && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                      )}
                    >
                      <div>{String(d.dayNum).padStart(2, '0')}</div>
                      <div className="text-[10px] font-normal lowercase opacity-80">
                        {d.isToday ? 'сьогодні' : d.weekday}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleEmployees.map((emp) => {
                  const isCurrentUser = emp.id === session.employeeId;
                  return (
                    <tr
                      key={emp.id}
                      className={cn(
                        'hover:bg-slate-50/70 dark:hover:bg-slate-800/25',
                        isCurrentUser && 'bg-indigo-500/[0.04]'
                      )}
                    >
                      <td
                        className={cn(
                          'sticky left-0 z-10 px-4 py-2.5 border-r border-slate-200 dark:border-slate-800',
                          isCurrentUser
                            ? 'bg-indigo-50 dark:bg-slate-900 border-l-2 border-l-indigo-500'
                            : 'bg-white dark:bg-slate-900'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => openEmployeeModal(emp.id)}
                          className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group w-full min-w-0"
                        >
                          <Avatar name={emp.fullName} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate max-w-[135px]">
                                {formatShortName(emp.fullName)}
                              </span>
                              {isCurrentUser && (
                                <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  Ви
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[160px]">{emp.roleTitle}</div>
                          </div>
                        </button>
                      </td>
                      {windowInfo.days.map((d) => {
                        const s = shiftMap.get(`${emp.id}__${d.iso}`);
                        const locId = s ? resolveLocationId(emp.id, d.iso, s) : '';
                        const locName = locId ? getLocationName(locId) : '';
                        return (
                          <td
                            key={d.iso}
                            className={cn(
                              'px-1.5 py-2 text-center border-r border-slate-100 dark:border-slate-800/50',
                              d.isWeekend && 'bg-slate-100/50 dark:bg-slate-950/35',
                              d.isToday && 'bg-emerald-500/[0.06]'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => openCell(emp.id, d.iso)}
                              title={s && locName ? `${getShiftMeta(s.shiftType).label} · ${locName}` : undefined}
                              className={cn(
                                'w-full max-w-[150px] rounded-md border px-2 py-2 transition-colors cursor-pointer',
                                s
                                  ? getShiftMeta(s.shiftType).cls
                                  : 'border-dashed border-slate-200 dark:border-slate-800 text-slate-400 hover:border-indigo-500/40'
                              )}
                            >
                              {s ? (
                                <>
                                  <div className="text-[11px] font-semibold leading-tight truncate">
                                    {getShiftMeta(s.shiftType).label}
                                  </div>
                                  <div className="mt-1 flex items-center justify-center gap-1 text-[10px] opacity-85 min-w-0">
                                    {locName && locName !== '—' ? (
                                      <>
                                        <MapPin className="h-2.5 w-2.5 shrink-0" />
                                        <span className="truncate">{locName}</span>
                                      </>
                                    ) : (
                                      <span className="opacity-60">—</span>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <span className="text-[11px]">+</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div ref={scrollContainerRef} className="overflow-x-auto">
            <div className={cn('w-full', scale === 'quarter' ? 'min-w-[880px]' : 'min-w-[1040px]')}>
              {/* Header row */}
              <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <div
                  ref={stickyTimelineHeaderRef}
                  className="w-60 shrink-0 px-4 py-2.5 border-r border-slate-200 dark:border-slate-800 sticky left-0 bg-slate-50 dark:bg-slate-800/95 z-20"
                >
                  Співробітник
                </div>
                <div ref={timelineHeaderTrackRef} className="relative flex-1 min-w-0 h-9">
                  {windowInfo.months.map((m, idx) => (
                    <div
                      key={`${m.label}-${idx}`}
                      style={{ left: `${m.leftPct}%`, width: `${m.widthPct}%` }}
                      className="absolute top-0 bottom-0 flex items-center justify-center border-r border-slate-200 dark:border-slate-800 last:border-r-0 uppercase tracking-wide"
                    >
                      {m.label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Employee timeline rows */}
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {visibleEmployees.map((emp) => {
                  const isCurrentUser = emp.id === session.employeeId;
                  const segments = buildTimelineSegments(emp.id);

                  return (
                    <div
                      key={emp.id}
                      className={cn(
                        'flex items-stretch min-h-[54px] hover:bg-slate-50/70 dark:hover:bg-slate-800/25',
                        isCurrentUser && 'bg-indigo-500/[0.04]'
                      )}
                    >
                      <div
                        className={cn(
                          'w-60 shrink-0 px-4 py-2.5 border-r border-slate-200 dark:border-slate-800 sticky left-0 z-10 flex items-center gap-2',
                          isCurrentUser
                            ? 'bg-indigo-50 dark:bg-slate-900 border-l-2 border-l-indigo-500'
                            : 'bg-white dark:bg-slate-900'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => openEmployeeModal(emp.id)}
                          className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group w-full min-w-0"
                        >
                          <Avatar name={emp.fullName} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate max-w-[135px]">
                                {formatShortName(emp.fullName)}
                              </span>
                              {isCurrentUser && (
                                <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  Ви
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[160px]">{emp.roleTitle}</div>
                          </div>
                        </button>
                      </div>

                      <div className="relative flex-1 min-w-0">
                        {/* Month gridlines */}
                        <div className="absolute inset-0 pointer-events-none">
                          {windowInfo.months.map((m, idx) => (
                            <div
                              key={`${m.label}-${idx}`}
                              style={{ left: `${m.leftPct}%`, width: `${m.widthPct}%` }}
                              className="absolute top-0 bottom-0 border-r border-slate-100 dark:border-slate-800/60 last:border-r-0"
                            />
                          ))}
                        </div>

                        {/* Today vertical marker */}
                        {windowInfo.todayPct !== null && (
                          <div
                            style={{ left: `${windowInfo.todayPct}%` }}
                            className="absolute top-0 bottom-0 w-px bg-emerald-500/80 z-10 pointer-events-none"
                          />
                        )}

                        {/* Shift bars */}
                        {segments.map((seg) => {
                          const meta = getShiftMeta(seg.shiftType);
                          const locName = seg.locationId ? getLocationName(seg.locationId) : '';
                          const startOffset = diffDays(windowInfo.start, seg.startDate);
                          const leftPct = (startOffset / windowInfo.totalDays) * 100;
                          const widthPct = Math.max((seg.daysCount / windowInfo.totalDays) * 100, 0.9);
                          const dateLabel =
                            seg.startDate === seg.endDate
                              ? formatDateRu(seg.startDate)
                              : `${formatDateRu(seg.startDate)} — ${formatDateRu(seg.endDate)} (${seg.daysCount} дн.)`;
                          const titleText = `${formatShortName(emp.fullName)}: ${meta.label}${locName && locName !== '—' ? ` · ${locName}` : ''} · ${dateLabel}`;

                          return (
                            <button
                              key={seg.id}
                              type="button"
                              title={titleText}
                              onClick={() => openCell(emp.id, seg.startDate)}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className={cn(
                                'absolute top-2 bottom-2 z-10 flex items-center gap-1 rounded-md border px-1.5 text-left text-[10px] font-medium transition-opacity hover:opacity-90 overflow-hidden whitespace-nowrap cursor-pointer',
                                meta.cls
                              )}
                            >
                              {widthPct >= 4 && (
                                <span className="truncate">
                                  {meta.label}
                                  {widthPct >= 10 && locName && locName !== '—' ? ` · ${locName}` : ''}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {windowInfo.todayPct !== null && (
          <div className="flex flex-wrap items-center justify-end border-t border-slate-200 dark:border-slate-800 px-4 py-2 text-[11px] text-emerald-600 dark:text-emerald-400 bg-slate-50/50 dark:bg-slate-900/50">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-0.5 bg-emerald-500" />
              Сьогодні ({formatShortDateRu(today)})
            </span>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Редагування зайнятості"
        subtitle={editing?.employeeId ? `${getEmployeeName(editing.employeeId)} · ${formatDateRu(editing.date)}` : ''}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Співробітник">
            <Select
              value={editing?.employeeId ?? ''}
              onChange={(e) => setEditing({ ...editing, employeeId: e.target.value })}
            >
              {db.Employees.filter((e) => !e.isArchived).map((e) => (
                <option key={e.id} value={e.id}>
                  {formatShortName(e.fullName)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Дата початку" required>
              <Input
                type="date"
                required
                value={editing?.date ?? today}
                onChange={(e) => {
                  const next = e.target.value;
                  setEditing({ ...editing, date: next });
                  if (endDate && next && endDate < next) {
                    setEndDate('');
                  }
                }}
              />
            </Field>
            <Field label="Дата закінчення">
              <Input
                type="date"
                min={editing?.date || undefined}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Дія / Вид робіт">
            <Select
              value={editing?.shiftType ?? activeActions[0]?.id ?? ''}
              onChange={(e) => {
                const nextKey = e.target.value;
                setEditing({
                  ...editing,
                  shiftType: nextKey,
                });
              }}
            >
              {activeActions.map((act) => (
                <option key={act.id} value={act.id}>
                  {act.name}
                </option>
              ))}
              {editing?.shiftType && !activeActions.some((act) => act.id === editing.shiftType) && (
                <option value={editing.shiftType}>{getShiftMeta(editing.shiftType).label}</option>
              )}
            </Select>
          </Field>
          <Field label="Локація">
            <Select
              value={editing?.locationId ?? ''}
              onChange={(e) => setEditing({ ...editing, locationId: e.target.value })}
            >
              <option value="">Не вказувати</option>
              {activeLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Примітка">
            <Textarea rows={2} value={editing?.note ?? ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
          </Field>
          <div className="flex items-center justify-between gap-2 pt-2">
            <div>
              {(editing?.id || editing?.sourceDailyLogId) && (perm.canArchive || perm.canEdit) && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    if (editing.id) {
                      const existing = db.Shifts.find((s) => s.id === editing.id);
                      if (existing) {
                        setModalOpen(false);
                        setDeleteTarget(existing);
                      }
                    } else if (editing.sourceDailyLogId && editing.employeeId && editing.date) {
                      const syn = shiftMap.get(`${editing.employeeId}__${editing.date}`);
                      if (syn) {
                        setModalOpen(false);
                        setDeleteTarget(syn);
                      }
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Видалити
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Скасувати
              </Button>
              <Button type="submit" variant="primary">
                Зберегти
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити запис зайнятості?"
        message={
          deleteTarget
            ? `Зайнятість ${getEmployeeName(deleteTarget.employeeId)} за ${formatDateRu(deleteTarget.date)} (${getShiftMeta(deleteTarget.shiftType).label}) буде видалено.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteShift}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
