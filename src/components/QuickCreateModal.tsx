import React, { useState } from 'react';
import { ClipboardCheck, UserPlus, Package, Palmtree, CalendarDays } from 'lucide-react';
import { useApp } from '../core/appContext';
import { DailyLog } from '../core/types';
import { buildShiftFromDailyLog } from '../core/shiftSync';
import { Button, Field, Input, Modal, Select, Textarea } from '../core/ui';
import { nowIso, todayIso, uid } from '../core/utils';

export function QuickCreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, session, upsertRecord, pushToast, setActiveRoute } = useApp();
  const [mode, setMode] = useState<'menu' | 'checkin'>('menu');

  const activeLocs = db.Locations.filter((l) => !l.isArchived && l.status === 'active');
  const [locId, setLocId] = useState(activeLocs[0]?.id ?? '');
  const [actionId, setActionId] = useState(db.Actions[0]?.id ?? '');
  const [comment, setComment] = useState('');

  const actionsForLoc = db.Actions.filter((a) => !a.isArchived && a.isActive);

  const handleClose = () => {
    setMode('menu');
    onClose();
  };

  const submitQuickLog = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedLocId = activeLocs.some((l) => l.id === locId) ? locId : activeLocs[0]?.id ?? '';
    const resolvedActionId = actionsForLoc.some((a) => a.id === actionId)
      ? actionId
      : actionsForLoc[0]?.id ?? '';
    if (!resolvedLocId || !resolvedActionId) {
      pushToast('warning', 'Оберіть локацію та дію');
      return;
    }
    const today = todayIso();
    const record: DailyLog = {
      id: uid('dl'),
      date: today,
      employeeId: session.employeeId,
      locationId: resolvedLocId,
      actionId: resolvedActionId,
      startTime: '09:00',
      endTime: '17:00',
      hours: 8,
      status: 'in_progress',
      comment,
      version: 1,
      updatedAt: nowIso(),
      updatedBy: session.email,
      isArchived: false,
    };
    const res = upsertRecord('DailyLogs', record);
    if (res.ok) {
      const existingShift = db.Shifts.find(
        (s) => !s.isArchived && s.employeeId === record.employeeId && s.date === record.date
      );
      upsertRecord('Shifts', buildShiftFromDailyLog(record, existingShift, session.email));
      pushToast('success', 'Швидку відмітку за сьогодні збережено в графіку');
      setComment('');
      handleClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      size="md"
      title={mode === 'menu' ? 'Швидке створення' : 'Швидка відмітка за сьогодні'}
    >
      {mode === 'menu' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMode('checkin')}
            className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left transition-colors hover:border-indigo-500/50 active:bg-slate-50 dark:active:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <ClipboardCheck className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Щоденна відмітка</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Відмітитися на локації сьогодні</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveRoute('employees');
              handleClose();
            }}
            className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left transition-colors hover:border-indigo-500/50 active:bg-slate-50 dark:active:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <UserPlus className="h-5 w-5 text-indigo-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Співробітник</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Відкрити реєстр персоналу</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveRoute('shifts');
              handleClose();
            }}
            className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left transition-colors hover:border-indigo-500/50 active:bg-slate-50 dark:active:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <CalendarDays className="h-5 w-5 text-sky-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Зайнятість у табелі</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Перейти до графіка зайнятості</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveRoute('assets');
              handleClose();
            }}
            className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left transition-colors hover:border-indigo-500/50 active:bg-slate-50 dark:active:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <Package className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Видача майна</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Інструмент, техніка, ЗІЗ</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveRoute('vacations');
              handleClose();
            }}
            className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left transition-colors hover:border-indigo-500/50 active:bg-slate-50 dark:active:bg-slate-800/50 transition-colors cursor-pointer sm:col-span-2"
          >
            <Palmtree className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Відпустка</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Додати період у графік відпусток</div>
            </div>
          </button>
        </div>
      ) : (
        <form onSubmit={submitQuickLog} className="space-y-4">
          <Field label="Локація" required>
            <Select value={locId} onChange={(e) => setLocId(e.target.value)}>
              {activeLocs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Дія" required>
            <Select value={actionId} onChange={(e) => setActionId(e.target.value)}>
              {actionsForLoc.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Коментар">
            <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Нотатка..." />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMode('menu')}>
              Назад
            </Button>
            <Button type="submit" variant="primary">
              Зберегти відмітку
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
