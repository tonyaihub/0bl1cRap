import React, { useMemo, useState } from 'react';
import { Search, Users, MapPin, Package, Palmtree } from 'lucide-react';
import { useApp } from '../core/appContext';
import { formatDateRu, formatShortName } from '../core/utils';
import { Input, Modal } from '../core/ui';

export function GlobalSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, setActiveRoute, getEmployeeName, openEmployeeModal } = useApp();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: Array<{ id: string; group: string; title: string; subtitle: string; route: string }> = [];

    for (const e of db.Employees) {
      if (e.isArchived) continue;
      if (
        e.fullName.toLowerCase().includes(q) ||
        (e.rank ?? '').toLowerCase().includes(q) ||
        (e.callsign ?? '').toLowerCase().includes(q) ||
        e.roleTitle.toLowerCase().includes(q)
      ) {
        out.push({
          id: e.id,
          group: 'Співробітник',
          title: formatShortName(e.fullName),
          subtitle: [e.rank, e.callsign, e.roleTitle].filter(Boolean).join(' · '),
          route: 'employees',
        });
      }
    }
    for (const l of db.Locations) {
      if (l.isArchived) continue;
      if (l.name.toLowerCase().includes(q) || l.address.toLowerCase().includes(q)) {
        out.push({ id: l.id, group: 'Локація', title: l.name, subtitle: l.address || 'Локація', route: 'dashboard' });
      }
    }
    for (const a of db.Assets) {
      if (a.isArchived) continue;
      if (a.assetName.toLowerCase().includes(q) || a.serialNumber.toLowerCase().includes(q)) {
        out.push({ id: a.id, group: 'Актив', title: a.assetName, subtitle: a.serialNumber, route: 'assets' });
      }
    }
    for (const v of db.Vacations) {
      if (v.isArchived) continue;
      const empName = getEmployeeName(v.employeeId);
      if (empName.toLowerCase().includes(q) || v.note.toLowerCase().includes(q)) {
        out.push({
          id: v.id,
          group: 'Відпустка',
          title: empName,
          subtitle: `${formatDateRu(v.startDate)} — ${formatDateRu(v.endDate)} (${v.daysCount} дн.)`,
          route: 'vacations',
        });
      }
    }
    return out.slice(0, 14);
  }, [db, query, getEmployeeName]);

  const iconFor = (group: string) => {
    if (group === 'Співробітник') return <Users className="h-4 w-4 text-indigo-400" />;
    if (group === 'Локація') return <MapPin className="h-4 w-4 text-emerald-400" />;
    if (group === 'Актив') return <Package className="h-4 w-4 text-sky-400" />;
    return <Palmtree className="h-4 w-4 text-emerald-400" />;
  };

  return (
    <Modal open={open} onClose={onClose} title="Глобальний пошук" size="md">
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Введіть ПІБ, позивний, локацію, серійний номер..."
            className="pl-9"
          />
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
          {!query.trim() ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Почніть введення для пошуку по всіх модулях системи
            </p>
          ) : results.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">Нічого не знайдено</p>
          ) : (
            results.map((r) => (
              <button
                key={`${r.group}-${r.id}`}
                type="button"
                onClick={() => {
                  if (r.group === 'Співробітник') {
                    openEmployeeModal(r.id);
                  } else {
                    setActiveRoute(r.route);
                  }
                  onClose();
                  setQuery('');
                }}
                className="flex w-full items-center gap-3 px-2 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 rounded-lg transition-colors cursor-pointer"
              >
                {iconFor(r.group)}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{r.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {r.group} · {r.subtitle}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
