Вот полный файл. Замените им содержимое `src/modules/vacations/VacationsView.tsx` в ai.studio. Это рабочая версия из истории репозитория: проверка типов и сборка проходят.

```tsx
import React, { useMemo, useState } from 'react';
import {
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  List,
  Palmtree,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Vacation, VacationStatus, VacationType } from '../../core/types';
import { useApp } from '../../core/appContext';
import { Avatar, Button, Card, ConfirmDialog, Field, Input, Modal, Select, StatusTag, Textarea } from '../../core/ui';
import { addDaysIso, cn, formatDateRu, formatShortName, nowIso, todayIso, uid } from '../../core/utils';

type TimelineScale = 'month' | 'quarter' | 'year';
type StatusFilter = 'all' | 'active' | 'upcoming' | 'completed' | 'cancelled';

const VACATION_TYPE_LABELS: Record<VacationType, string> = {
  annual: 'Щорічна',
  unpaid: 'Без збереження',
  study: 'Навчальна',
  additional: 'Додаткова',
  other: 'Інша',
};

const VACATION_STATUS_LABELS: Record<VacationStatus, string> = {
  active: 'Зараз у відпустці',
  approved: 'Затверджено',
  planned: 'Заплановано',
  completed: 'Завершено',
  cancelled: 'Скасовано',
};

function parseIsoMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  if (!startIso || !endIso) return 0;
  const diff = Math.round((parseIsoMs(endIso) - parseIsoMs(startIso)) / 86400000);
  return diff >= 0 ? diff + 1 : 0;
}

function diffDays(fromIso: string, toIso: string): number {
  return Math.round((parseIsoMs(toIso) - parseIsoMs(fromIso)) / 86400000);
}

function computeVacationStatus(v: Vacation, today: string): VacationStatus {
  if (v.status === 'cancelled') return 'cancelled';
  if (v.startDate <= today && today <= v.endDate) return 'active';
  if (v.endDate < today) return 'completed';
  if (v.status === 'approved') return 'approved';
  return 'planned';
}

function formatShortDateRu(iso: string): string {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}`;
}

function getMonthNameRu(year: number, monthIdx: number): string {
  const d = new Date(year, monthIdx, 1);
  return d.toLocaleDateString('uk-UA', { month: 'short' }).replace('.', '');
}

function getMonthLongRu(year: number, monthIdx: number): string {
  const d = new Date(year, monthIdx, 1);
  const label = d.toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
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
    const qStartIdx = Math.floor((m - 1) / 3) * 3; // 0, 3, 6, 9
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

function StatusBadge({ status }: { status: VacationStatus }) {
  if (status === 'active') return <StatusTag tone="emerald">Зараз у відпустці</StatusTag>;
  if (status === 'approved') return <StatusTag tone="indigo">Затверджено</StatusTag>;
  if (status === 'planned') return <StatusTag tone="sky">Заплановано</StatusTag>;
  if (status === 'completed') return <StatusTag tone="slate">Завершено</StatusTag>;
  return <StatusTag tone="rose">Скасовано</StatusTag>;
}

const BAR_STYLES: Record<VacationStatus, string> = {
  active:
    'bg-emerald-500/25 dark:bg-emerald-500/30 border-emerald-500 text-emerald-900 dark:text-emerald-100 ring-1 ring-emerald-500/40 shadow-sm',
  approved:
    'bg-indigo-500/20 dark:bg-indigo-500/25 border-indigo-500/70 text-indigo-900 dark:text-indigo-100',
  planned:
    'bg-sky-500/15 dark:bg-sky-500/20 border-sky-500/60 border-dashed text-sky-900 dark:text-sky-100',
  completed:
    'bg-slate-200/80 dark:bg-slate-700/60 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300',
  cancelled:
    'bg-rose-500/10 border-rose-500/40 border-dashed text-rose-700 dark:text-rose-300 line-through opacity-75',
};

export function VacationsView() {
  const { db, session, can, upsertRecord, deleteRecord, pushToast, getEmployeeName, openEmployeeModal } = useApp();
  const perm = can('Vacations');
  const today = todayIso();

  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [scale, setScale] = useState<TimelineScale>('quarter');
  const [anchorDate, setAnchorDate] = useState<string>(today);
  const [onlyWithVacations, setOnlyWithVacations] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | VacationType>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Vacation | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Vacation | null>(null);
  const [form, setForm] = useState<Partial<Vacation>>({});
  const [formError, setFormError] = useState('');
  const [kpiModal, setKpiModal] = useState<'active' | 'upcoming' | 'nearest' | null>(null);

  const employeesMap = useMemo(() => {
    const map = new Map<string, (typeof db.Employees)[number]>();
    for (const e of db.Employees) {
      map.set(e.id, e);
    }
    return map;
  }, [db.Employees]);

  const activeEmployees = useMemo(
    () =>
      db.Employees.filter((e) => !e.isArchived && e.status !== 'dismissed').sort((a, b) =>
        a.fullName.localeCompare(b.fullName, 'uk')
      ),
    [db.Employees]
  );

  // Scope-filtered vacations
  const scopedVacations = useMemo(() => {
    return db.Vacations.filter((v) => {
      if (v.isArchived) return false;
      if (perm.scope === 'own' && v.employeeId !== session.employeeId) return false;
      return true;
    }).map((v) => ({
      record: v,
      computedStatus: computeVacationStatus(v, today),
    }));
  }, [db.Vacations, perm.scope, session.employeeId, today]);

  // Currently active vacations (always shown prominently regardless of timeline navigation)
  const currentVacations = useMemo(
    () =>
      scopedVacations
        .filter((x) => x.computedStatus === 'active')
        .sort((a, b) => a.record.endDate.localeCompare(b.record.endDate)),
    [scopedVacations]
  );

  // Filtered vacations
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedVacations
      .filter(({ record: v, computedStatus }) => {
        if (typeFilter !== 'all' && v.vacationType !== typeFilter) return false;
        if (statusFilter === 'active' && computedStatus !== 'active') return false;
        if (statusFilter === 'upcoming' && computedStatus !== 'planned' && computedStatus !== 'approved') return false;
        if (statusFilter === 'completed' && computedStatus !== 'completed') return false;
        if (statusFilter === 'cancelled' && computedStatus !== 'cancelled') return false;
        if (!q) return true;
        const emp = employeesMap.get(v.employeeId);
        return (
          getEmployeeName(v.employeeId).toLowerCase().includes(q) ||
          (emp?.roleTitle ?? '').toLowerCase().includes(q) ||
          VACATION_TYPE_LABELS[v.vacationType].toLowerCase().includes(q) ||
          v.note.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const order: Record<VacationStatus, number> = {
          active: 0,
          approved: 1,
          planned: 2,
          completed: 3,
          cancelled: 4,
        };
        const diffOrder = order[a.computedStatus] - order[b.computedStatus];
        if (diffOrder !== 0) return diffOrder;
        return a.record.startDate.localeCompare(b.record.startDate);
      });
  }, [scopedVacations, search, statusFilter, typeFilter, getEmployeeName, employeesMap]);

  const upcomingVacations = useMemo(
    () =>
      scopedVacations
        .filter((x) => x.computedStatus === 'planned' || x.computedStatus === 'approved')
        .sort((a, b) => a.record.startDate.localeCompare(b.record.startDate)),
    [scopedVacations]
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const active = currentVacations.length;
    const upcoming = upcomingVacations.length;
    const nearestReturn = currentVacations[0]?.record.endDate ?? null;
    const nextStart = upcomingVacations[0]?.record.startDate ?? null;
    return { active, upcoming, nearestReturn, nextStart };
  }, [currentVacations, upcomingVacations]);

  // Timeline window calculations
  const windowInfo = useMemo(() => {
    const range = getWindowRange(anchorDate, scale);
    const totalDays = diffDaysInclusive(range.start, range.end);
    const todayOffset = diffDays(range.start, today);
    const todayInRange = todayOffset >= 0 && todayOffset < totalDays;
    const todayPct = todayInRange ? ((todayOffset + 0.5) / totalDays) * 100 : null;

    // Header segments (months for quarter/year, days for month)
    const months: Array<{ label: string; leftPct: number; widthPct: number }> = [];
    const days: Array<{ iso: string; dayNum: number; isWeekend: boolean; isToday: boolean }> = [];

    if (scale === 'month') {
      for (let i = 0; i < totalDays; i++) {
        const iso = addDaysIso(range.start, i);
        const [y, m, d] = iso.split('-').map(Number);
        const dow = new Date(y, m - 1, d).getDay();
        days.push({
          iso,
          dayNum: d,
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
          label: getMonthNameRu(dt.getFullYear(), dt.getMonth()),
          leftPct: (cursor / totalDays) * 100,
          widthPct: (dim / totalDays) * 100,
        });
        cursor += dim;
      }
    }

    return { ...range, totalDays, todayPct, months, days };
  }, [anchorDate, scale, today]);

  // Rows for timeline
  const timelineRows = useMemo(() => {
    const byEmp = new Map<string, Array<{ record: Vacation; computedStatus: VacationStatus }>>();
    for (const item of filtered) {
      // Only include items that overlap visible range
      if (item.record.endDate < windowInfo.start || item.record.startDate > windowInfo.end) continue;
      const list = byEmp.get(item.record.employeeId) ?? [];
      list.push(item);
      byEmp.set(item.record.employeeId, list);
    }

    const q = search.trim().toLowerCase();
    const scopePool =
      perm.scope === 'own' ? activeEmployees.filter((e) => e.id === session.employeeId) : activeEmployees;
    const baseList = onlyWithVacations
      ? scopePool.filter((e) => byEmp.has(e.id))
      : scopePool.filter((e) => {
          if (!q) return true;
          return e.fullName.toLowerCase().includes(q) || e.roleTitle.toLowerCase().includes(q) || byEmp.has(e.id);
        });

    // Sort: employees currently on vacation first, then by name
    return baseList
      .map((emp) => {
        const items = (byEmp.get(emp.id) ?? []).sort((a, b) => a.record.startDate.localeCompare(b.record.startDate));
        const hasActive = items.some((x) => x.computedStatus === 'active');
        const daysInPeriod = items
          .filter((x) => x.computedStatus !== 'cancelled')
          .reduce((sum, x) => {
            const s = x.record.startDate < windowInfo.start ? windowInfo.start : x.record.startDate;
            const e = x.record.endDate > windowInfo.end ? windowInfo.end : x.record.endDate;
            return sum + diffDaysInclusive(s, e);
          }, 0);
        return { emp, items, hasActive, daysInPeriod };
      })
      .sort((a, b) => {
        if (a.hasActive !== b.hasActive) return a.hasActive ? -1 : 1;
        return a.emp.fullName.localeCompare(b.emp.fullName, 'uk');
      });
  }, [filtered, activeEmployees, windowInfo.start, windowInfo.end, onlyWithVacations, search, perm.scope, session.employeeId]);

  const openCreate = (employeeId?: string) => {
    setEditing(null);
    setFormError('');
    setForm({
      employeeId: employeeId ?? activeEmployees[0]?.id ?? '',
      vacationType: 'annual',
      startDate: today,
      endDate: addDaysIso(today, 13),
      status: 'planned',
      note: '',
    });
    setModalOpen(true);
  };

  const openEdit = (v: Vacation) => {
    setEditing(v);
    setFormError('');
    setForm({ ...v });
    setModalOpen(true);
  };

  const formDaysCount = diffDaysInclusive(form.startDate ?? '', form.endDate ?? '');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const startDate = form.startDate ?? '';
    const endDate = form.endDate ?? '';
    if (!form.employeeId) {
      setFormError('Оберіть співробітника');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setFormError('Дата закінчення не може бути раніше дати початку');
      return;
    }
    const daysCount = diffDaysInclusive(startDate, endDate);
    const chosenStatus: VacationStatus =
      form.status === 'cancelled'
        ? 'cancelled'
        : startDate <= today && today <= endDate
          ? 'active'
          : endDate < today
            ? 'completed'
            : form.status === 'approved'
              ? 'approved'
              : 'planned';

    const record: Vacation = editing
      ? {
          ...editing,
          employeeId: form.employeeId,
          vacationType: (form.vacationType ?? 'annual') as VacationType,
          startDate,
          endDate,
          daysCount,
          status: chosenStatus,
          note: form.note ?? '',
        }
      : {
          id: uid('vac'),
          employeeId: form.employeeId,
          vacationType: (form.vacationType ?? 'annual') as VacationType,
          startDate,
          endDate,
          daysCount,
          status: chosenStatus,
          note: form.note ?? '',
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };

    const res = upsertRecord('Vacations', record);
    if (res.ok) {
      pushToast('success', editing ? 'Запис про відпустку оновлено' : 'Відпустку додано до графіка');
      setModalOpen(false);
    }
  };

  const confirmArchive = () => {
    if (!archiveTarget) return;
    const res = deleteRecord('Vacations', archiveTarget.id);
    if (res.ok) {
      pushToast('success', 'Запис про відпустку видалено');
    }
    setArchiveTarget(null);
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Відпустки</h1>
          <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
            Графік відпусток співробітників, включно з поточними та запланованими періодами
          </p>
        </div>
        <div className="flex items-center gap-2">
          {perm.canCreate && (
            <Button variant="primary" size="sm" onClick={() => openCreate()}>
              <Plus className="h-4 w-4" />
              Додати відпустку
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2">
        <Card className="px-2.5 py-2 sm:py-2.5" onClick={() => setKpiModal('active')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400 sm:text-xs">Зараз у відпустці</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-lg leading-none font-bold tabular-nums text-emerald-600 dark:text-emerald-400 sm:text-xl">{kpis.active}</span>
              <Palmtree className="h-4 w-4 shrink-0 text-emerald-500 sm:h-3.5 sm:w-3.5" />
            </span>
          </div>
        </Card>
        <Card className="px-2.5 py-2 sm:py-2.5" onClick={() => setKpiModal('upcoming')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400 sm:text-xs">Заплановано</span>
            <span className="text-lg leading-none font-bold tabular-nums text-indigo-600 dark:text-indigo-400 sm:text-xl">{kpis.upcoming}</span>
          </div>
        </Card>
        <Card className="col-span-2 px-2.5 py-2 sm:col-span-1 sm:py-2.5" onClick={() => setKpiModal('nearest')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400 sm:text-xs">
              {kpis.nearestReturn ? 'Найближчий вихід' : 'Найближчий старт'}
            </span>
            <span className="shrink-0 text-sm leading-none font-bold tabular-nums text-slate-900 dark:text-slate-100 sm:text-base">
              {kpis.nearestReturn
                ? formatDateRu(kpis.nearestReturn)
                : kpis.nextStart
                  ? formatDateRu(kpis.nextStart)
                  : '—'}
            </span>
          </div>
        </Card>
      </div>

      {/* Currently on vacation strip */}
      {currentVacations.length > 0 && (
        <section className="space-y-1.5 sm:space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Зараз у відпустці ({currentVacations.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1.5 sm:gap-3">
            {currentVacations.map(({ record: v }) => {
              const emp = employeesMap.get(v.employeeId);
              const name = emp?.fullName ?? '—';
              const daysLeft = diffDays(today, v.endDate);
              return (
                <Card
                  key={v.id}
                  onClick={perm.canEdit ? () => openEdit(v) : undefined}
                  className="p-2.5 sm:p-4 border-emerald-500/30 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEmployeeModal(v.employeeId);
                      }}
                      className="flex items-center gap-3 min-w-0 text-left hover:opacity-80 transition-opacity cursor-pointer group"
                    >
                      <Avatar name={name} size="md" />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                          {formatShortName(name)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {emp?.roleTitle}
                        </div>
                      </div>
                    </button>
                    <StatusTag tone="emerald">
                      {daysLeft === 0 ? 'Останній день' : `Залишилось ${daysLeft + 1} дн.`}
                    </StatusTag>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs border-t border-emerald-500/15 pt-2 sm:mt-3 sm:pt-2.5">
                    <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                      {formatDateRu(v.startDate)} — {formatDateRu(v.endDate)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">{VACATION_TYPE_LABELS[v.vacationType]}</span>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters & View Switch */}
      <Card className="p-2.5 space-y-2 sm:p-4 sm:space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Співробітник, посада, нотатка..."
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
            <option value="all">Усі статуси</option>
            <option value="active">Зараз у відпустці</option>
            <option value="upcoming">Майбутні</option>
            <option value="completed">Завершені</option>
            <option value="cancelled">Скасовані</option>
          </Select>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | VacationType)}>
            <option value="all">Усі типи</option>
            {(Object.entries(VACATION_TYPE_LABELS) as Array<[VacationType, string]>).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </Select>
          <div className="flex items-center justify-end gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                viewMode === 'timeline'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              Графік
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              )}
            >
              <List className="h-3.5 w-3.5" />
              Список
            </button>
          </div>
        </div>
      </Card>

      {/* Main Content: Timeline vs Table */}
      {viewMode === 'timeline' ? (
        <Card className="overflow-hidden">
          {/* Timeline toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-2.5 py-1.5 sm:gap-3 sm:px-4 sm:py-3">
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
              <Button variant="ghost" size="sm" onClick={() => setAnchorDate(today)}>
                Сьогодні
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyWithVacations}
                  onChange={(e) => setOnlyWithVacations(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                />
                Лише з відпустками
              </label>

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
          </div>

          {/* Scrollable Gantt chart */}
          <div className="overflow-x-auto">
            <div className={cn('w-full', scale === 'month' ? 'min-w-[920px]' : scale === 'quarter' ? 'min-w-[820px]' : 'min-w-[960px]')}>
              {/* Header row */}
              <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <div className="w-60 shrink-0 px-3 py-2 sm:px-4 sm:py-2.5 border-r border-slate-200 dark:border-slate-800 sticky left-0 bg-slate-50 dark:bg-slate-800/95 z-20">
                  Співробітник
                </div>
                <div className="relative flex-1 min-w-0">
                  {scale === 'month' ? (
                    <div className="flex h-full">
                      {windowInfo.days.map((d) => (
                        <div
                          key={d.iso}
                          className={cn(
                            'flex-1 flex items-center justify-center py-2.5 border-r border-slate-200/70 dark:border-slate-800/70 last:border-r-0 tabular-nums',
                            d.isWeekend && 'bg-slate-200/40 dark:bg-slate-900/50',
                            d.isToday && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                          )}
                        >
                          {d.dayNum}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="relative h-9">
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
                  )}
                </div>
              </div>

              {/* Employee rows */}
              {timelineRows.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                  Немає відпусток в обраному періоді. Спробуйте перемкнути квартал або зняти фільтр.
                </div>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {timelineRows.map(({ emp, items, hasActive, daysInPeriod }) => (
                    <div
                      key={emp.id}
                      className={cn(
                        'flex items-stretch min-h-[52px] hover:bg-slate-50/70 dark:hover:bg-slate-800/25',
                        hasActive && 'bg-emerald-500/[0.03]'
                      )}
                    >
                      <div className="w-60 shrink-0 px-3 py-2 sm:px-4 sm:py-2.5 border-r border-slate-200 dark:border-slate-800 sticky left-0 bg-white dark:bg-slate-900 z-10 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openEmployeeModal(emp.id)}
                          className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-80 transition-opacity cursor-pointer group"
                        >
                          <Avatar name={emp.fullName} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                              {formatShortName(emp.fullName)}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {hasActive ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">У відпустці</span>
                              ) : (
                                emp.roleTitle
                              )}
                            </div>
                          </div>
                        </button>
                        {daysInPeriod > 0 && (
                          <span className="shrink-0 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {daysInPeriod}д
                          </span>
                        )}
                      </div>

                      <div className="relative flex-1 min-w-0">
                        {/* Grid lines */}
                        {scale === 'month' ? (
                          <div className="absolute inset-0 flex pointer-events-none">
                            {windowInfo.days.map((d) => (
                              <div
                                key={d.iso}
                                className={cn(
                                  'flex-1 border-r border-slate-100 dark:border-slate-800/50 last:border-r-0',
                                  d.isWeekend && 'bg-slate-100/60 dark:bg-slate-950/40'
                                )}
                              />
                            ))}
                          </div>
                        ) : (
                          <div className="absolute inset-0 pointer-events-none">
                            {windowInfo.months.map((m, idx) => (
                              <div
                                key={`${m.label}-${idx}`}
                                style={{ left: `${m.leftPct}%`, width: `${m.widthPct}%` }}
                                className="absolute top-0 bottom-0 border-r border-slate-100 dark:border-slate-800/60 last:border-r-0"
                              />
                            ))}
                          </div>
                        )}

                        {/* Today vertical marker */}
                        {windowInfo.todayPct !== null && (
                          <div
                            style={{ left: `${windowInfo.todayPct}%` }}
                            className="absolute top-0 bottom-0 w-px bg-emerald-500/80 z-10 pointer-events-none"
                          />
                        )}

                        {/* Vacation bars */}
                        {items.map(({ record: v, computedStatus }) => {
                          const clampedStart = v.startDate < windowInfo.start ? windowInfo.start : v.startDate;
                          const clampedEnd = v.endDate > windowInfo.end ? windowInfo.end : v.endDate;
                          const startOffset = diffDays(windowInfo.start, clampedStart);
                          const span = diffDaysInclusive(clampedStart, clampedEnd);
                          const leftPct = (startOffset / windowInfo.totalDays) * 100;
                          const widthPct = Math.max((span / windowInfo.totalDays) * 100, 1.5);
                          const titleText = `${getEmployeeName(v.employeeId)}: ${VACATION_TYPE_LABELS[v.vacationType]} (${formatDateRu(v.startDate)} — ${formatDateRu(v.endDate)}, ${diffDaysInclusive(v.startDate, v.endDate)} дн.)${v.note ? ` · ${v.note}` : ''}`;

                          return (
                            <button
                              key={v.id}
                              type="button"
                              title={titleText}
                              onClick={() => (perm.canEdit ? openEdit(v) : undefined)}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                              className={cn(
                                'absolute top-2 bottom-2 z-10 flex items-center gap-1.5 rounded-md border px-2 text-left text-[11px] font-medium transition-opacity hover:opacity-90 overflow-hidden whitespace-nowrap',
                                perm.canEdit ? 'cursor-pointer' : 'cursor-default',
                                BAR_STYLES[computedStatus]
                              )}
                            >
                              <span className="truncate tabular-nums">
                                {formatShortDateRu(v.startDate)}–{formatShortDateRu(v.endDate)}
                                {computedStatus === 'active' && ' · Зараз'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 border-t border-slate-200 dark:border-slate-800 px-3 py-2 sm:px-4 sm:py-2.5 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/50">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm border border-emerald-500 bg-emerald-500/30" />
              Зараз у відпустці
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm border border-indigo-500/70 bg-indigo-500/25" />
              Затверджено
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm border border-dashed border-sky-500/70 bg-sky-500/20" />
              Заплановано
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm border border-slate-400 bg-slate-300/70 dark:bg-slate-700/70" />
              Завершено
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm border border-dashed border-rose-500/60 bg-rose-500/10" />
              Скасовано
            </span>
            {windowInfo.todayPct !== null && (
              <span className="inline-flex items-center gap-1.5 ml-auto text-emerald-600 dark:text-emerald-400">
                <span className="h-3 w-0.5 bg-emerald-500" />
                Сьогодні ({formatShortDateRu(today)})
              </span>
            )}
          </div>
        </Card>
      ) : (
        /* Table View */
        <>
        {/* Mobile card list */}
        <Card className="overflow-hidden sm:hidden">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Немає записів за обраними фільтрами
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map(({ record: v, computedStatus }) => {
                const days = diffDaysInclusive(v.startDate, v.endDate);
                const daysToStart = diffDays(today, v.startDate);
                const daysLeft = diffDays(today, v.endDate);
                return (
                  <div key={v.id} className="space-y-2 px-3 py-2.5 sm:px-4 sm:py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(v.employeeId)}
                        className="flex min-w-0 items-center gap-2.5 text-left"
                      >
                        <Avatar name={getEmployeeName(v.employeeId)} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {getEmployeeName(v.employeeId)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {VACATION_TYPE_LABELS[v.vacationType]}
                          </div>
                        </div>
                      </button>
                      <StatusBadge status={computedStatus} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="tabular-nums text-slate-700 dark:text-slate-300">
                        {formatDateRu(v.startDate)} — {formatDateRu(v.endDate)}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{days} дн.</span>
                    </div>
                    <div className="text-xs tabular-nums">
                      {computedStatus === 'active' ? (
                        <span className="font-medium text-emerald-600 dark:text-emerald-400">
                          {daysLeft === 0 ? 'Останній день' : `Залишилось ${daysLeft + 1} дн.`}
                        </span>
                      ) : computedStatus === 'planned' || computedStatus === 'approved' ? (
                        <span className="text-slate-600 dark:text-slate-300">Через {daysToStart} дн.</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </div>
                    {v.note && (
                      <div className="text-xs text-slate-500 dark:text-slate-400">{v.note}</div>
                    )}
                    {(perm.canEdit || perm.canArchive) && (
                      <div className="flex items-center justify-end gap-1 pt-1">
                        {perm.canEdit && (
                          <Button variant="ghost" size="sm" onClick={() => openEdit(v)} title="Редагувати" aria-label="Редагувати">
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        {perm.canArchive && (
                          <Button variant="ghost" size="sm" onClick={() => setArchiveTarget(v)} title="Видалити" aria-label="Видалити">
                            <Trash2 className="h-4 w-4 text-rose-500" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="hidden overflow-hidden sm:block">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Співробітник</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Тип відпустки</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Період</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Днів</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Термін</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Статус</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Нотатка</th>
                  {(perm.canEdit || perm.canArchive) && <th className="px-3 py-2 sm:px-4 sm:py-3 text-right font-medium">Дії</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      Немає записів за обраними фільтрами
                    </td>
                  </tr>
                ) : (
                  filtered.map(({ record: v, computedStatus }) => {
                    const days = diffDaysInclusive(v.startDate, v.endDate);
                    const daysToStart = diffDays(today, v.startDate);
                    const daysLeft = diffDays(today, v.endDate);
                    return (
                      <tr
                        key={v.id}
                        className={cn(
                          'hover:bg-slate-50 dark:hover:bg-slate-800/35',
                          computedStatus === 'active' && 'bg-emerald-500/[0.03]'
                        )}
                      >
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          <button
                            type="button"
                            onClick={() => openEmployeeModal(v.employeeId)}
                            className="flex items-center gap-2.5 text-left hover:opacity-80 transition-opacity cursor-pointer group"
                          >
                            <Avatar name={getEmployeeName(v.employeeId)} size="sm" />
                            <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                              {getEmployeeName(v.employeeId)}
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-700 dark:text-slate-300">
                          {VACATION_TYPE_LABELS[v.vacationType]}
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatDateRu(v.startDate)} — {formatDateRu(v.endDate)}
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {days}
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs tabular-nums whitespace-nowrap">
                          {computedStatus === 'active' ? (
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">
                              {daysLeft === 0 ? 'Останній день' : `Залишилось ${daysLeft + 1} дн.`}
                            </span>
                          ) : computedStatus === 'planned' || computedStatus === 'approved' ? (
                            <span className="text-slate-600 dark:text-slate-300">Через {daysToStart} дн.</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3">
                          <StatusBadge status={computedStatus} />
                        </td>
                        <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {v.note || '—'}
                        </td>
                        {(perm.canEdit || perm.canArchive) && (
                          <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {perm.canEdit && (
                                <Button variant="ghost" size="sm" onClick={() => openEdit(v)} title="Редагувати">
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {perm.canArchive && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setArchiveTarget(v)}
                                  title="Видалити"
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
        </>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Редагувати відпустку' : 'Додати відпустку'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Співробітник" required>
              <Select
                value={form.employeeId ?? ''}
                onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                required
              >
                {activeEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatShortName(e.fullName)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Тип відпустки" required>
              <Select
                value={form.vacationType ?? 'annual'}
                onChange={(e) => setForm({ ...form, vacationType: e.target.value as VacationType })}
              >
                {(Object.entries(VACATION_TYPE_LABELS) as Array<[VacationType, string]>).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Дата початку" required>
              <Input
                type="date"
                value={form.startDate ?? ''}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                required
              />
            </Field>
            <Field label="Дата закінчення" required>
              <Input
                type="date"
                value={form.endDate ?? ''}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                required
              />
            </Field>
            <Field
              label="Статус"
              hint={
                form.status !== 'cancelled' &&
                form.startDate &&
                form.endDate &&
                form.startDate <= today &&
                today <= form.endDate
                  ? 'Період включає сьогодні — відобразиться як поточний'
                  : undefined
              }
            >
              <Select
                value={form.status === 'active' || form.status === 'completed' ? 'approved' : form.status ?? 'planned'}
                onChange={(e) => setForm({ ...form, status: e.target.value as VacationStatus })}
              >
                <option value="planned">Заплановано</option>
                <option value="approved">Затверджено</option>
                <option value="cancelled">Скасовано</option>
              </Select>
            </Field>
            <Field label="Календарних днів">
              <div className="flex h-[38px] items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 px-3 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {formDaysCount > 0 ? `${formDaysCount} дн.` : '—'}
              </div>
            </Field>
          </div>
          <Field label="Нотатка">
            <Textarea
              rows={2}
              value={form.note ?? ''}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Хто заміщує, коментар..."
            />
          </Field>
          <div className="flex items-center justify-between gap-2 pt-2">
            <div>
              {editing && perm.canArchive && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setModalOpen(false);
                    setArchiveTarget(editing);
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

      <Modal
        open={Boolean(kpiModal)}
        onClose={() => setKpiModal(null)}
        title={
          kpiModal === 'active'
            ? `Зараз у відпустці (${currentVacations.length})`
            : kpiModal === 'upcoming'
              ? `Заплановані відпустки (${upcomingVacations.length})`
              : kpis.nearestReturn
                ? 'Найближчі виходи з відпустки'
                : 'Найближчі старти відпусток'
        }
        size="lg"
      >
        {(() => {
          const items =
            kpiModal === 'active'
              ? currentVacations
              : kpiModal === 'upcoming'
                ? upcomingVacations
                : kpis.nearestReturn
                  ? currentVacations
                  : upcomingVacations;

          if (items.length === 0) {
            return (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {kpiModal === 'active'
                  ? 'Наразі ніхто не перебуває у відпустці.'
                  : 'Запланованих відпусток поки немає.'}
              </div>
            );
          }

          return (
            <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
              {items.map(({ record: v, computedStatus }) => {
                const emp = employeesMap.get(v.employeeId);
                const fullName = emp?.fullName ?? '—';
                const days = diffDaysInclusive(v.startDate, v.endDate);
                const daysLeft = diffDays(today, v.endDate);
                const daysToStart = diffDays(today, v.startDate);
                const returnDate = addDaysIso(v.endDate, 1);

                return (
                  <div
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 p-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={fullName} size="md" />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setKpiModal(null);
                            openEmployeeModal(v.employeeId);
                          }}
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left truncate block"
                        >
                          {formatShortName(fullName)}
                        </button>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {[emp?.rank, emp?.callsign, VACATION_TYPE_LABELS[v.vacationType]].filter(Boolean).join(' · ')}
                        </div>
                        <div className="mt-1 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatDateRu(v.startDate)} — {formatDateRu(v.endDate)} ({days} дн.)
                          {kpiModal === 'nearest' && computedStatus === 'active' && (
                            <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-medium">
                              Вихід: {formatDateRu(returnDate)}
                            </span>
                          )}
                        </div>
                        {v.note && (
                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{v.note}</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {computedStatus === 'active' ? (
                        <StatusTag tone="emerald">
                          {daysLeft === 0 ? 'Останній день' : `Залишилось ${daysLeft + 1} дн.`}
                        </StatusTag>
                      ) : (
                        <StatusTag tone={computedStatus === 'approved' ? 'indigo' : 'sky'}>
                          {daysToStart === 0
                            ? 'Сьогодні'
                            : daysToStart === 1
                              ? 'Завтра'
                              : `Через ${daysToStart} дн.`}
                        </StatusTag>
                      )}
                      {perm.canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setKpiModal(null);
                            openEdit(v);
                          }}
                          title="Редагувати"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Видалити запис про відпустку?"
        message={
          archiveTarget
            ? `Відпустку співробітника ${getEmployeeName(archiveTarget.employeeId)} (${formatDateRu(archiveTarget.startDate)} — ${formatDateRu(archiveTarget.endDate)}) буде видалено з графіка.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
```