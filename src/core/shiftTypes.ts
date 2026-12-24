import { DictionaryItem, ShiftType } from './types';
import { ACTION_COLOR_STYLES } from './utils';

export interface ShiftTypeOption {
  key: string;
  label: string;
  cls: string;
  defaultHours: number;
  isActive: boolean;
}

export const DEFAULT_SHIFT_META: Array<{ key: ShiftType; label: string; color: string; defaultHours: number }> = [
  { key: 'day', label: 'Денна зміна', color: 'emerald', defaultHours: 8 },
  { key: 'night', label: 'Нічна зміна', color: 'indigo', defaultHours: 8 },
  { key: 'remote', label: 'Дистанційно', color: 'sky', defaultHours: 8 },
  { key: 'vacation', label: 'Відпустка', color: 'amber', defaultHours: 0 },
  { key: 'sick', label: 'Лікарняний', color: 'rose', defaultHours: 0 },
  { key: 'business_trip', label: 'Відрядження', color: 'teal', defaultHours: 8 },
  { key: 'day_off', label: 'Вихідний', color: 'slate', defaultHours: 0 },
];

export function getShiftDefinitions(dictionaries: DictionaryItem[]): ShiftTypeOption[] {
  const items = dictionaries
    .filter((d) => !d.isArchived && d.dictType === 'shiftType')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  if (items.length === 0) {
    return DEFAULT_SHIFT_META.map((d) => ({
      key: d.key as string,
      label: d.label,
      cls: ACTION_COLOR_STYLES[d.color] ?? ACTION_COLOR_STYLES.slate,
      defaultHours: d.defaultHours,
      isActive: true,
    }));
  }

  return items.map((d) => ({
    key: d.key,
    label: d.label,
    cls: ACTION_COLOR_STYLES[d.color] ?? ACTION_COLOR_STYLES.slate,
    defaultHours: d.defaultHours ?? 8,
    isActive: d.isActive,
  }));
}

const DAILY_PROMPT_KEY = 'staffsystem_daily_shift_prompt_v1';

export function hasSeenDailyShiftPrompt(employeeId: string, dateIso: string): boolean {
  try {
    const raw = localStorage.getItem(DAILY_PROMPT_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[employeeId] === dateIso;
  } catch {
    return false;
  }
}

export function markDailyShiftPromptSeen(employeeId: string, dateIso: string): void {
  try {
    const raw = localStorage.getItem(DAILY_PROMPT_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[employeeId] = dateIso;
    localStorage.setItem(DAILY_PROMPT_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}
