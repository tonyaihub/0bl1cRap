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
    title: `${y} рікc,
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
 