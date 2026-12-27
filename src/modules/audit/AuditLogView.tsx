import React, { useMemo, useState } from 'react';
import { Search, Eye } from 'lucide-react';
import { AuditLogEntry } from '../../core/types';
import { useApp } from '../../core/appContext';
import { Button, Card, Input, Modal, Select, StatusTag } from '../../core/ui';
import { formatDateTimeRu } from '../../core/utils';

const ACTION_META: Record<AuditLogEntry['action'], { label: string; tone: 'emerald' | 'sky' | 'amber' | 'rose' | 'indigo' | 'slate' }> = {
  create: { label: 'Створення', tone: 'emerald' },
  update: { label: 'Зміна', tone: 'sky' },
  archive: { label: 'Архівація', tone: 'amber' },
  restore: { label: 'Відновлення', tone: 'indigo' },
  delete: { label: 'Видалення', tone: 'rose' },
  batch_update: { label: 'Пакетне', tone: 'indigo' },
  conflict_resolved: { label: 'Конфлікт вирішено', tone: 'rose' },
  sync: { label: 'Синхронізація', tone: 'slate' },
};

function prettyJson(raw: string): string {
  if (!raw) return '—';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AuditLogView() {
  const { db } = useApp();
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const entityTypes = useMemo(() => Array.from(new Set(db.AuditLog.map((a) => a.entityType))), [db.AuditLog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.AuditLog.filter((entry) => {
      if (entityFilter !== 'all' && entry.entityType !== entityFilter) return false;
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (dateFilter && !entry.timestamp.startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        entry.actorEmail.toLowerCase().includes(q) ||
        entry.entityId.toLowerCase().includes(q) ||
        entry.entityType.toLowerCase().includes(q) ||
        entry.afterJson.toLowerCase().includes(q)
      );
    });
  }, [db.AuditLog, entityFilter, actionFilter, dateFilter, search]);

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Журнал змін</h1>
          <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
            Історія дій у режимі append-only ({filtered.length})
          </p>
        </div>
      </div>

      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Email, ID, вміст..." className="pl-9" />
          </div>
          <Select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)}>
            <option value="all">Усі аркуші / сутності</option>
            {entityTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </Select>
          <Select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
            <option value="all">Усі дії</option>
            {Object.entries(ACTION_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
          <Input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
        </div>
      </Card>

      {/* Mobile card list */}
      <div className="space-y-2.5 sm:hidden">
        {filtered.length === 0 ? (
          <Card className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Записів не знайдено
          </Card>
        ) : (
          filtered.map((entry) => (
            <Card key={entry.id} className="space-y-2 p-3 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {entry.entityType}
                  </div>
                  <div className="truncate text-[11px] font-mono text-slate-500">{entry.entityId}</div>
                </div>
                <StatusTag tone={ACTION_META[entry.action].tone}>{ACTION_META[entry.action].label}</StatusTag>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                <div className="truncate">{entry.actorEmail}</div>
                <div className="tabular-nums text-slate-500">{formatDateTimeRu(entry.timestamp)}</div>
              </div>
              <Button variant="secondary" size="sm" className="w-full" onClick={() => setSelected(entry)}>
                <Eye className="h-4 w-4" />
                Переглянути зміни
              </Button>
            </Card>
          ))
        )}
      </div>

      <Card className="hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Час</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Користувач</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Аркуш / ID</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Дія</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 text-right font-medium">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {formatDateTimeRu(entry.timestamp)}
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs font-medium text-slate-900 dark:text-slate-100">{entry.actorEmail}</td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{entry.entityType}</div>
                    <div className="text-[11px] font-mono text-slate-500">{entry.entityId}</div>
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3">
                    <StatusTag tone={ACTION_META[entry.action].tone}>{ACTION_META[entry.action].label}</StatusTag>
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                    <Button variant="ghost" size="sm" onClick={() => setSelected(entry)}>
                      <Eye className="h-3.5 w-3.5" />
                      Перегляд
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="xl"
        title={selected ? `Запис аудиту: ${selected.entityType} / ${selected.entityId}` : ''}
        subtitle={selected ? `${selected.actorEmail} · ${formatDateTimeRu(selected.timestamp)}` : ''}
      >
        {selected && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">До зміни</div>
              <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-700 dark:text-slate-300">
                {prettyJson(selected.beforeJson)}
              </pre>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">Після зміни</div>
              <pre className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-700 dark:text-slate-300">
                {prettyJson(selected.afterJson)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
