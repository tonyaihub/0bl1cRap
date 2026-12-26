import { DailyLog, Shift } from './types';
import { nowIso, uid } from './utils';

export type ScheduleShift = Shift & {
  sourceDailyLogId?: string;
};

export function getLatestDailyLogsByEmpDate(logs: DailyLog[]): Map<string, DailyLog> {
  const map = new Map<string, DailyLog>();
  for (const dl of logs) {
    if (dl.isArchived) continue;
    const key = `${dl.employeeId}__${dl.date}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, dl);
      continue;
    }
    const cmp = (dl.updatedAt || '').localeCompare(prev.updatedAt || '');
    if (cmp > 0 || (cmp === 0 && dl.version >= prev.version)) {
      map.set(key, dl);
    }
  }
  return map;
}

export function buildShiftFromDailyLog(
  log: DailyLog,
  existingShift: Shift | undefined,
  actorEmail: string
): Shift {
  if (existingShift) {
    return {
      ...existingShift,
      date: log.date,
      shiftType: log.actionId,
      locationId: log.locationId || existingShift.locationId || '',
      actualHours: log.hours,
      status: log.status === 'completed' ? 'completed' : 'confirmed',
      note: log.comment || existingShift.note || '',
    };
  }
  return {
    id: uid('sh'),
    employeeId: log.employeeId,
    date: log.date,
    shiftType: log.actionId,
    plannedHours: log.hours || 8,
    actualHours: log.hours,
    status: log.status === 'completed' ? 'completed' : 'confirmed',
    locationId: log.locationId,
    note: log.comment || '',
    version: 1,
    updatedAt: nowIso(),
    updatedBy: actorEmail,
    isArchived: false,
  };
}

export function mergeShiftsWithDailyLogs(
  shifts: Shift[],
  logs: DailyLog[]
): ScheduleShift[] {
  const byKey = new Map<string, ScheduleShift>();

  for (const s of shifts) {
    if (s.isArchived) continue;
    const key = `${s.employeeId}__${s.date}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, s);
      continue;
    }
    const cmp = (s.updatedAt || '').localeCompare(prev.updatedAt || '');
    if (cmp > 0 || (cmp === 0 && s.version >= prev.version)) {
      byKey.set(key, s);
    }
  }

  const latestLogs = getLatestDailyLogsByEmpDate(logs);
  for (const [key, dl] of latestLogs.entries()) {
    if (byKey.has(key)) continue;
    byKey.set(key, {
      id: `dl_syn_${dl.id}`,
      employeeId: dl.employeeId,
      date: dl.date,
      shiftType: dl.actionId,
      plannedHours: dl.hours || 8,
      actualHours: dl.hours,
      status: dl.status === 'completed' ? 'completed' : 'confirmed',
      locationId: dl.locationId,
      note: dl.comment || '',
      version: dl.version,
      updatedAt: dl.updatedAt,
      updatedBy: dl.updatedBy,
      isArchived: false,
      sourceDailyLogId: dl.id,
    });
  }

  return Array.from(byKey.values());
}
