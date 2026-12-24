import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Grid,
  List,
  Search,
  UserMinus,
  Users,
  Palmtree,
  Package,
} from 'lucide-react';
import { LocationItem } from '../../core/types';
import { useApp } from '../../core/appContext';
import { canAccessEmployeeByScope } from '../../core/permissions';
import { AvatarStack, Button, Card, Input } from '../../core/ui';
import { cn, formatDateRu, formatShortName, todayIso } from '../../core/utils';
import { LocationDrawer, LocationStatusBadge } from './LocationDrawer';
import { UnassignedModal, UnassignedRow } from './UnassignedModal';

export function DashboardView() {
  const { db, session, can, setActiveRoute, getDepartmentLabel } = useApp();
  const today = todayIso();

  const [locSearch, setLocSearch] = useState('');
  const [locStatus, setLocStatus] = useState<'all' | LocationItem['status']>('all');
  const [locView, setLocView] = useState<'grid' | 'list'>('grid');
  const [periodMode, setPeriodMode] = useState<'today' | 'period'>('today');
  const [selectedLocId, setSelectedLocId] = useState<string | null>(null);
  const [unassignedDate, setUnassignedDate] = useState(today);
  const [unassignedOpen, setUnassignedOpen] = useState(false);

  const allLocIds = useMemo(() => db.Locations.map((l) => l.id), [db.Locations]);
  const empScope = can('Employees').scope;

  const visibleEmployees = useMemo(
    () =>
      db.Employees.filter(
        (e) =>
          !e.isArchived &&
          canAccessEmployeeByScope(session, empScope, e.id, e.allowedLocationIds, allLocIds)
      ),
    [db.Employees, session, empScope, allLocIds]
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const active = visibleEmployees.filter((e) => e.status === 'active').length;
    const absent = visibleEmployees.filter(
      (e) => e.status === 'vacation' || e.status === 'sick' || e.status === 'business_trip'
    ).length;
    const activeVacations = db.Vacations.filter(
      (v) => !v.isArchived && v.status !== 'cancelled' && v.startDate <= today && v.endDate >= today
    ).length;
    const issuedAssets = db.Assets.filter((a) => !a.isArchived && a.status === 'assigned').length;
    return { total: visibleEmployees.length, active, absent, activeVacations, issuedAssets };
  }, [visibleEmployees, db.Vacations, db.Assets, today]);

  // Compute unique employees per location
  const locationStats = useMemo(() => {
    const stats = new Map<string, { empIds: Set<string>; names: string[] }>();
    for (const loc of db.Locations) {
      stats.set(loc.id, { empIds: new Set(), names: [] });
    }

    for (const la of db.LocationAssignments) {
      if (la.isArchived || la.status === 'completed') continue;
      if (periodMode === 'today') {
        if (la.startDate > today) continue;
        if (la.endDate && la.endDate < today) continue;
      }
      const bucket = stats.get(la.locationId);
      if (bucket) bucket.empIds.add(la.employeeId);
    }

    for (const dl of db.DailyLogs) {
      if (dl.isArchived) continue;
      if (periodMode === 'today' && dl.date !== today) continue;
      const bucket = stats.get(dl.locationId);
      if (bucket) bucket.empIds.add(dl.employeeId);
    }

    for (const bucket of stats.values()) {
      const names: string[] = [];
      bucket.empIds.forEach((eid) => {
        const emp = db.Employees.find((e) => e.id === eid && !e.isArchived);
        if (emp) names.push(formatShortName(emp.fullName));
      });
      bucket.names = names;
    }
    return stats;
  }, [db.Locations, db.LocationAssignments, db.DailyLogs, db.Employees, periodMode, today]);

  const filteredLocations = useMemo(() => {
    const q = locSearch.trim().toLowerCase();
    return db.Locations.filter((l) => {
      if (l.isArchived) return false;
      if (locStatus !== 'all' && l.status !== locStatus) return false;
      if (!q) return true;
      return l.name.toLowerCase().includes(q) || l.address.toLowerCase().includes(q);
    });
  }, [db.Locations, locSearch, locStatus]);

  // Unassigned employees calculation (Section 12)
  const unassignedData = useMemo(() => {
    const activePool = visibleEmployees.filter((e) => e.status !== 'dismissed' && e.status !== 'inactive');
    const assignedIds = new Set<string>();

    for (const la of db.LocationAssignments) {
      if (la.isArchived || la.status === 'completed') continue;
      if (la.startDate <= unassignedDate && (!la.endDate || la.endDate >= unassignedDate)) {
        assignedIds.add(la.employeeId);
      }
    }
    for (const dl of db.DailyLogs) {
      if (dl.isArchived) continue;
      if (dl.date === unassignedDate) {
        assignedIds.add(dl.employeeId);
      }
    }

    const rows: UnassignedRow[] = [];
    for (const emp of activePool) {
      if (assignedIds.has(emp.id)) continue;
      // Absence reason from employee or Shifts
      let absenceReason: UnassignedRow['absenceReason'] = null;
      if (emp.status === 'vacation' || emp.status === 'sick' || emp.status === 'business_trip') {
        absenceReason = emp.status;
      } else {
        const shift = db.Shifts.find((s) => !s.isArchived && s.employeeId === emp.id && s.date === unassignedDate);
        if (shift && (shift.shiftType === 'vacation' || shift.shiftType === 'sick' || shift.shiftType === 'business_trip')) {
          absenceReason = shift.shiftType;
        }
      }

      // Last known location
      let lastLoc = '';
      let lastDate = '';
      for (const dl of db.DailyLogs) {
        if (dl.isArchived || dl.employeeId !== emp.id) continue;
        if (!lastDate || dl.date > lastDate) {
          lastDate = dl.date;
          lastLoc = db.Locations.find((l) => l.id === dl.locationId)?.name ?? '';
        }
      }
      if (!lastLoc) {
        const prevAssign = db.LocationAssignments.find((la) => !la.isArchived && la.employeeId === emp.id);
        if (prevAssign) {
          lastLoc = db.Locations.find((l) => l.id === prevAssign.locationId)?.name ?? '';
          lastDate = prevAssign.endDate || prevAssign.startDate;
        }
      }

      rows.push({
        employee: emp,
        absenceReason,
        lastLocationName: lastLoc,
        lastSeenDate: lastDate,
        departmentLabel: getDepartmentLabel(emp.departmentId),
      });
    }

    const freeCount = rows.filter((r) => !r.absenceReason).length;
    const absentCount = rows.length - freeCount;
    return { rows, freeCount, absentCount };
  }, [visibleEmployees, db.LocationAssignments, db.DailyLogs, db.Shifts, db.Locations, unassignedDate, getDepartmentLabel]);

  const selectedLocation = useMemo(
    () => db.Locations.find((l) => l.id === selectedLocId) ?? null,
    [db.Locations, selectedLocId]
  );

  const activeVacationsCount = useMemo(
    () =>
      db.Vacations.filter(
        (v) => !v.isArchived && v.status !== 'cancelled' && v.startDate <= today && v.endDate >= today
      ).length,
    [db.Vacations, today]
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Операційний огляд
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Зведення персоналу, активних локацій та щоденних відміток на {formatDateRu(today)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setActiveRoute('checkin')}>
            Відкрити відмітку за сьогодні
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
        <Card className="p-4" onClick={() => setActiveRoute('employees')}>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Усього співробітників</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{kpis.total}</div>
        </Card>
        <Card className="p-4" onClick={() => setActiveRoute('employees')}>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Активні</span>
            <Building2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{kpis.active}</div>
        </Card>
        <Card className="p-4" onClick={() => setActiveRoute('shifts')}>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Відсутні</span>
            <UserMinus className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">{kpis.absent}</div>
        </Card>
        <Card className="p-4" onClick={() => setActiveRoute('vacations')}>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>У відпустці зараз</span>
            <Palmtree className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{kpis.activeVacations}</div>
        </Card>
        <Card className="p-4 col-span-2 md:col-span-1" onClick={() => setActiveRoute('assets')}>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Видано майна</span>
            <Package className="h-4 w-4 text-sky-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{kpis.issuedAssets}</div>
        </Card>
      </div>

      {/* Current vacations notice */}
      {activeVacationsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3">
          <div className="flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-300">
            <Palmtree className="h-4 w-4 shrink-0" />
            <span>
              Зараз у відпустці: <strong className="tabular-nums">{activeVacationsCount}</strong>{' '}
              {activeVacationsCount === 1 ? 'співробітник' : activeVacationsCount < 5 ? 'співробітники' : 'співробітників'}.
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setActiveRoute('vacations')}>
            Відкрити графік відпусток
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Locations Interactive Block (Section 10) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Локації</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Натисніть на картку об'єкта, щоб побачити співробітників і періоди участі
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              <button
                type="button"
                onClick={() => setPeriodMode('today')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  periodMode === 'today'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                )}
              >
                Сьогодні
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('period')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  periodMode === 'period'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                )}
              >
                За весь період
              </button>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
              <button
                type="button"
                onClick={() => setLocView('grid')}
                className={cn(
                  'rounded-md p-1.5 transition-colors cursor-pointer',
                  locView === 'grid'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                )}
                aria-label="Сітка"
              >
                <Grid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLocView('list')}
                className={cn(
                  'rounded-md p-1.5 transition-colors cursor-pointer',
                  locView === 'list'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                )}
                aria-label="Список"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={locSearch}
              onChange={(e) => setLocSearch(e.target.value)}
              placeholder="Пошук за назвою локації..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(
              [
                ['all', 'Усі'],
                ['active', 'Активні'],
                ['in_development', 'У розробці'],
                ['inactive', 'Неактивні'],
              ] as const
            ).map(([status, label]) => (
              <button
                key={status}
                type="button"
                onClick={() => setLocStatus(status)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  locStatus === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Cards Grid / List */}
        {locView === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredLocations.map((loc) => {
              const st = locationStats.get(loc.id) ?? { empIds: new Set(), names: [] };
              return (
                <Card
                  key={loc.id}
                  onClick={() => setSelectedLocId(loc.id)}
                  className="flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="min-w-0 text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                        {loc.name}
                      </h3>
                      <LocationStatusBadge status={loc.status} />
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/90 pt-3.5">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {periodMode === 'today' ? 'Залучено сьогодні' : 'Залучено за період'}
                      </div>
                      <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {st.names.length} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">ос.</span>
                      </div>
                    </div>
                    {st.names.length > 0 ? (
                      <AvatarStack names={st.names} max={4} />
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-slate-500">Немає відміток</span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Локація</th>
                  <th className="px-4 py-2.5 font-medium">Статус</th>
                  <th className="px-4 py-2.5 text-right font-medium">Співробітники</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredLocations.map((loc) => {
                  const st = locationStats.get(loc.id) ?? { empIds: new Set(), names: [] };
                  return (
                    <tr
                      key={loc.id}
                      onClick={() => setSelectedLocId(loc.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{loc.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <LocationStatusBadge status={loc.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-3">
                          {st.names.length > 0 && <AvatarStack names={st.names} max={3} />}
                          <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{st.names.length}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Unassigned Employees Block (Section 12) */}
      <section>
        <Card
          onClick={() => setUnassignedOpen(true)}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6"
        >
          <div className="flex items-start gap-4">
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/15 p-3 text-amber-600 dark:text-amber-400">
              <UserMinus className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Незалучені співробітники
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Без активних призначень та відміток за{' '}
                <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {formatDateRu(unassignedDate)}
                </span>{' '}
                · вільно: <strong className="tabular-nums text-emerald-600 dark:text-emerald-400">{unassignedData.freeCount}</strong>
                {unassignedData.absentCount > 0 && (
                  <>
                    {' '}· у відпустці / на лікарняному / у відрядженні:{' '}
                    <strong className="tabular-nums text-slate-700 dark:text-slate-300">{unassignedData.absentCount}</strong>
                  </>
                )}
              </p>
            </div>
          </div>

          <div
            className="flex items-center gap-3 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <Input
              type="date"
              value={unassignedDate}
              onChange={(e) => setUnassignedDate(e.target.value)}
              className="w-40"
              aria-label="Дата для розрахунку незалучених"
            />
            <div className="flex items-center gap-3">
              <span className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {unassignedData.rows.length}
              </span>
              <Button variant="primary" size="sm" onClick={() => setUnassignedOpen(true)}>
                Відкрити список
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      </section>

      <LocationDrawer location={selectedLocation} onClose={() => setSelectedLocId(null)} />
      <UnassignedModal
        open={unassignedOpen}
        onClose={() => setUnassignedOpen(false)}
        targetDate={unassignedDate}
        rows={unassignedData.rows}
      />
    </div>
  );
}
