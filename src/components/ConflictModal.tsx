import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../core/appContext';
import { Button, Modal } from '../core/ui';

export function ConflictModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { syncState, resolveConflict } = useApp();
  const [showDiff, setShowDiff] = useState(true);
  const current = syncState.conflicts[0] ?? null;

  if (!current) {
    return (
      <Modal open={open} onClose={onClose} title="Конфлікти синхронізації" size="sm">
        <p className="text-sm text-slate-600 dark:text-slate-300">Активних конфліктів версій немає.</p>
      </Modal>
    );
  }

  const allKeys = Array.from(
    new Set([...Object.keys(current.localRecord), ...Object.keys(current.remoteRecord)])
  ).filter((k) => !['updatedAt', 'updatedBy'].includes(k));

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={`Конфлікт версій: ${current.sheet} / ${current.entityId}`}
      subtitle={`Залишилось конфліктів: ${syncState.conflicts.length}. Оберіть, яку версію зберегти.`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <Button variant="ghost" size="sm" onClick={() => setShowDiff((v) => !v)}>
            {showDiff ? 'Сховати diff' : 'Відкрити diff'}
          </Button>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void resolveConflict(current.id, 'accept_remote');
                if (syncState.conflicts.length <= 1) onClose();
              }}
            >
              Прийняти віддалену
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void resolveConflict(current.id, 'keep_local');
                if (syncState.conflicts.length <= 1) onClose();
              }}
            >
              Залишити мою версію
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Віддалена версія (v{String(current.remoteRecord.version ?? '?')}) оновилася пізніше за вашу базову версію.
          </span>
        </div>

        {showDiff && (
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Поле</th>
                  <th className="px-3 py-2 font-medium">Моя версія</th>
                  <th className="px-3 py-2 font-medium">Віддалена версія</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {allKeys.map((key) => {
                  const lv = String(current.localRecord[key] ?? '');
                  const rv = String(current.remoteRecord[key] ?? '');
                  const differs = lv !== rv;
                  return (
                    <tr key={key} className={differs ? 'bg-amber-500/10' : ''}>
                      <td className="px-3 py-2 font-mono font-medium text-slate-700 dark:text-slate-300">{key}</td>
                      <td className="px-3 py-2 text-slate-900 dark:text-slate-100">{lv || '—'}</td>
                      <td className="px-3 py-2 text-slate-900 dark:text-slate-100">{rv || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
