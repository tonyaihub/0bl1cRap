export type AppsScriptTableKey = 'users' | 'maino' | 'vacation' | 'work' | 'loc';

export interface AppsScriptTableInfo {
  key: AppsScriptTableKey;
  sheetTitle: string;
  title: string;
  description: string;
}

export const APPS_SCRIPT_TABLES: AppsScriptTableInfo[] = [
  { key: 'users', sheetTitle: 'Особовий склад', title: 'Особовий склад', description: 'Особовий склад підрозділу' },
  { key: 'maino', sheetTitle: 'Майно', title: 'Майно', description: 'Обладнання та інвентар' },
  { key: 'vacation', sheetTitle: 'Відпустки', title: 'Відпустки', description: 'Періоди відпусток' },
  { key: 'work', sheetTitle: 'Графік робіт', title: 'Графік робіт', description: 'Зміни та виконані роботи' },
  { key: 'loc', sheetTitle: 'Локації', title: 'Локації', description: 'Об’єкти та робочі ділянки' },
];

export interface AppsScriptPingResult {
  ok: boolean;
  app?: string;
  version?: number;
  timestamp?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  folderName?: string;
  tables?: Array<{ key: string; title?: string; sheetTitle?: string }>;
  error?: string;
}

export interface AppsScriptConnectionResult {
  ok: boolean;
  message: string;
  data?: AppsScriptPingResult;
}

const REQUEST_TIMEOUT_MS = 15000;

export function normalizeAppsScriptUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return trimmed.split('?')[0].split('#')[0].replace(/\/+$/, '');
}

export function isAppsScriptUrl(raw: string): boolean {
  try {
    const url = new URL(normalizeAppsScriptUrl(raw));
    if (url.protocol !== 'https:') return false;
    return (
      url.hostname === 'script.google.com' ||
      url.hostname.endsWith('.google.com') ||
      url.hostname.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function requestJson<T>(rawUrl: string, query: Record<string, string>, body?: unknown): Promise<T> {
  const base = normalizeAppsScriptUrl(rawUrl);
  if (!isAppsScriptUrl(base)) {
    throw new Error('Некоректне посилання Apps Script. Очікується URL, що починається з https://script.google.com/');
  }
  const params = new URLSearchParams(query);
  const url = `${base}?${params.toString()}`;
  const init: RequestInit = { method: body === undefined ? 'GET' : 'POST' };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    init.body = JSON.stringify(body);
  }
  const response = await fetchWithTimeout(url, init);
  if (!response.ok) {
    throw new Error(`Apps Script відповів кодом ${response.status}`);
  }
  const text = await response.text();
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    throw new Error('Apps Script повернув не JSON. Перевірте, що розгорнуто Web App і доступ відкрито для «Anyone».');
  }
  return parsed;
}

export async function checkAppsScriptConnection(rawUrl: string): Promise<AppsScriptConnectionResult> {
  const base = normalizeAppsScriptUrl(rawUrl);
  if (!base) {
    return { ok: false, message: 'Вкажіть посилання на розгорнутий Apps Script Web App' };
  }
  if (!isAppsScriptUrl(base)) {
    return { ok: false, message: 'Посилання має бути https://script.google.com/macros/s/…/exec' };
  }
  try {
    const data = await requestJson<AppsScriptPingResult>(base, { action: 'ping' });
    if (!data || data.ok !== true) {
      return { ok: false, message: data?.error || 'Apps Script повернув помилку', data };
    }
    return { ok: true, message: 'Зв’язок із Google Диском встановлено', data };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, message: 'Перевищено час очікування відповіді Apps Script' };
    }
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Не вдалося підключитися до Apps Script',
    };
  }
}

export async function readAppsScriptTable<T extends Record<string, unknown> = Record<string, unknown>>(
  rawUrl: string,
  table: AppsScriptTableKey
): Promise<T[]> {
  const data = await requestJson<{ ok: boolean; rows?: T[]; error?: string }>(rawUrl, {
    action: 'read',
    table,
  });
  if (!data.ok) {
    throw new Error(data.error || `Не вдалося прочитати таблицю ${table}`);
  }
  return Array.isArray(data.rows) ? data.rows : [];
}

export async function writeAppsScriptTable(
  rawUrl: string,
  table: AppsScriptTableKey,
  rows: Array<Record<string, unknown>>,
  replaceAll = false
): Promise<void> {
  const data = await requestJson<{ ok: boolean; error?: string }>(
    rawUrl,
    { action: replaceAll ? 'replace' : 'write', table },
    { rows }
  );
  if (!data.ok) {
    throw new Error(data.error || `Не вдалося записати таблицю ${table}`);
  }
}
