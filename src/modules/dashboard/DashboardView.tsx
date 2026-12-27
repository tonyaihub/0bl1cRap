import React, { useMemo, useState } from 'react';
import {
  Building2,
  Database,
  Grid,
  List,
  Sparkles,
  Upload,
  UserMinus,
  Users,
  Palmtree,
  Plus,
} from 'lucide-react';
import { useApp } from '../../core/appContext';
import { canAccessEmployeeByScope } from '../../core/permissions';
import { AvatarStack, Button, Card } from '../../core/ui';
import { cn, formatDateRu, formatShortName, todayIso } from '../../core/utils';
import { LocationDrawer, LocationStatusDot } from './LocationDrawer';
import { DailyShiftModal } from '../../components/DailyShiftModal';

export function DashboardView() {
  const {
    db,
    session,
    can,
    setActiveRoute,
    getDepartmentLabel,
    dbEmpty,
    isAdmin,
    hasLocalCacheToMigrate,
    migrating,
    migrateLocalDataToDb,
    seedInitialDataToDb,
  } = useApp();
  const today = todayIso();

  const [locView, setLocView] = useState<'grid' | 'list'>('grid');
  const [selectedLocId, setSelectedLocId] = useState<string | null>(null);
  const [dailyShiftOpen, setDailyShiftOpen] = useState(false);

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
    return { total: visibleEmployees.length, active, absent, activeVacations };
  }, [visibleEmployees, db.Vacations, today]);

  // Compute unique employees per location
  const locationStats = useMemo(() => {
    const stats = new Map<string, { empIds: Set<string>; names: string[] }>();
    for (const loc of db.Locations) {
      stats.set(loc.id, { empIds: new Set(), names: [] });
    }

    for (const la of db.LocationAssignments) {
      if (la.isArchived || la.status === 'completed') continue;
      if (la.startDate > today) continue;
      if (la.endDate && la.endDate < today) continue;
      const bucket = stats.get(la.locationId);
      if (bucket) bucket.empIds.add(la.employeeId);
    }

    for (const dl of db.DailyLogs) {
      if (dl.isArchived) continue;
      if (dl.date !== today) continue;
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
  }, [db.Locations, db.LocationAssignments, db.DailyLogs, db.Employees, today]);

  const filteredLocations = useMemo(
    () => db.Locations.filter((l) => !l.isArchived),
    [db.Locations]
  );

  // Sort: locations with assigned employees first, unused (НЕ ЗАДІЯНА) after
  const sortedLocations = useMemo(() => {
    return [...filteredLocations].sort((a, b) => {
      const aActive = (locationStats.get(a.id)?.names.length ?? 0) > 0 ? 0 : 1;
      const bActive = (locationStats.get(b.id)?.names.length ?? 0) > 0 ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return 0;
    });
  }, [filteredLocations, locationStats]);

  const selectedLocation = useMemo(
    () => db.Locations.find((l) => l.id === selectedLocId) ?? null,
    [db.Locations, selectedLocId]
  );

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:items-end">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Дашборд
          </h1>
          <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
            Зведення персоналу, активних локацій та щоденних відміток на {formatDateRu(today)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" className="h-11 sm:h-10" onClick={() => setDailyShiftOpen(true)}>
            <Plus className="h-4 w-4" />
            Відмітитись
          </Button>
        </div>
      </div>

      {dbEmpty && isAdmin && (
        <Card className="p-5 border-indigo-500/30 bg-indigo-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-start gap-3">
            <Database className="h-5 w-5 text-indigo-500 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                База даних Firestore порожня
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Перенесіть існуючі локальні дані з цього браузера або заповніть базу стартовим набором записів.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasLocalCacheToMigrate && (
              <Button
                variant="primary"
                size="sm"
                disabled={migrating}
                onClick={() => void migrateLocalDataToDb()}
              >
                <Upload className="h-4 w-4" />
                {migrating ? 'Перенесення...' : 'Перенести локальні дані в БД'}
              </Button>
            )}
            <Button
              variant={hasLocalCacheToMigrate ? 'secondary' : 'primary'}
              size="sm"
              disabled={migrating}
              onClick={() => void seedInitialDataToDb()}
            >
              <Sparkles className="h-4 w-4" />
              {migrating ? 'Заповнення...' : 'Заповнити стартовими даними'}
            </Button>
          </div>
        </Card>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
        <Card className="px-2.5 py-2 sm:py-2.5" onClick={() => setActiveRoute('employees')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs text-slate-500 dark:text-slate-400 sm:text-sm">Усього</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-xl leading-none font-bold tabular-nums text-slate-900 dark:text-slate-100 sm:text-2xl">{kpis.total}</span>
              <Users className="h-4 w-4 shrink-0 text-slate-400 sm:h-3.5 sm:w-3.5" />
            </span>
          </div>
        </Card>
        <Card className="px-2.5 py-2 sm:py-2.5" onClick={() => setActiveRoute('employees')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs text-slate-500 dark:text-slate-400 sm:text-sm">Задіяно</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-xl leading-none font-bold tabular-nums text-emerald-600 dark:text-emerald-400 sm:text-2xl">{kpis.active}</span>
              <Building2 className="h-4 w-4 shrink-0 text-emerald-500 sm:h-3.5 sm:w-3.5" />
            </span>
          </div>
        </Card>
        <Card className="px-2.5 py-2 sm:py-2.5" onClick={() => setActiveRoute('shifts')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs text-slate-500 dark:text-slate-400 sm:text-sm">Відсутні</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-xl leading-none font-bold tabular-nums text-amber-600 dark:text-amber-400 sm:text-2xl">{kpis.absent}</span>
              <UserMinus className="h-4 w-4 shrink-0 text-amber-500 sm:h-3.5 sm:w-3.5" />
            </span>
          </div>
        </Card>
        <Card className="px-2.5 py-2 sm:py-2.5" onClick={() => setActiveRoute('vacations')}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs text-slate-500 dark:text-slate-400 sm:text-sm">У відпустці</span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="text-xl leading-none font-bold tabular-nums text-emerald-600 dark:text-emerald-400 sm:text-2xl">{kpis.activeVacations}</span>
              <Palmtree className="h-4 w-4 shrink-0 text-emerald-500 sm:h-3.5 sm:w-3.5" />
            </span>
          </div>
        </Card>
      </div>

      {/* Locations Interactive Block (Section 10) */}
      <section className="space-y-1.5 sm:space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">Локації</h2>
            <p className="hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
              Натисніть на картку об'єкта, щоб побачити співробітників і періоди участі
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-0.5 sm:p-1">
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

        {/* Cards Grid / List */}
        {locView === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-1.5 sm:gap-3">
            {sortedLocations.map((loc) => {
              const st = locationStats.get(loc.id) ?? { empIds: new Set(), names: [] };
              return (
                <Card
                  key={loc.id}
                  onClick={() => setSelectedLocId(loc.id)}
                                    className="flex flex-col justify-between p-2.5 sm:p-4">
                  <div>
                    <h3 className="flex items-start gap-2 min-w-0 text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
                      <LocationStatusDot status={loc.status} className="mt-0.5" />
                      <span className="truncate">{loc.name}</span>
                    </h3>
                  </div>

                  {st.names.length > 0 ? (
                    <div className="mt-1.5 flex items-center justify-between border-t border-slate-100 dark:border-slate-800/90 pt-1.5 sm:mt-2.5 sm:pt-2.5">
                      <div className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 sm:text-base">
                        Задіяно: {st.names.length} ос.
                      </div>
                      <AvatarStack names={st.names} max={3} />
                    </div>
                  ) : (
                    <div className="mt-1.5 flex items-center justify-center border-t border-slate-100 dark:border-slate-800/90 pt-1.5 sm:mt-2.5 sm:pt-2.5">
                      <span className="text-sm font-semibold text-slate-400 dark:text-slate-500">НЕ ЗАДІЯНА</span>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2 sm:px-4 sm:py-2.5 font-medium">Локація</th>
                  <th className="px-3 py-2 sm:px-4 sm:py-2.5 text-right font-medium">Співробітники</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sortedLocations.map((loc) => {
                  const st = locationStats.get(loc.id) ?? { empIds: new Set(), names: [] };
                  return (
                    <tr
                      key={loc.id}
                      onClick={() => setSelectedLocId(loc.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-2 sm:px-4 sm:py-3">
                        <div className="flex items-start gap-2 font-semibold text-slate-900 dark:text-slate-100">
                          <LocationStatusDot status={loc.status} className="mt-0.5" />
                          <span>{loc.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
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

      <LocationDrawer location={selectedLocation} onClose={() => setSelectedLocId(null)} />
      <DailyShiftModal open={dailyShiftOpen} onDone={() => setDailyShiftOpen(false)} />
    </div>
  );
}