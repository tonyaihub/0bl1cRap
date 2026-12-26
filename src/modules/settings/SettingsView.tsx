import React, { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Loader2, Moon, Sun, XCircle } from 'lucide-react';
import { Locale } from '../../core/types';
import { useApp } from '../../core/appContext';
import { MODULE_REGISTRY, isModuleEnabled } from '../../core/moduleRegistry';
import { Button, Card, Input, Select } from '../../core/ui';
import {
  APPS_SCRIPT_TABLES,
  AppsScriptConnectionResult,
  checkAppsScriptConnection,
  isAppsScriptUrl,
  normalizeAppsScriptUrl,
} from '../../services/googleDrive/appsScriptClient';

export function SettingsView() {
  const { settings, updateSettings, toggleModule, toggleTheme, pushToast } = useApp();
  const [appsScriptUrl, setAppsScriptUrl] = useState(settings.appsScriptUrl || '');
  const [checking, setChecking] = useState(false);
  const [connection, setConnection] = useState<AppsScriptConnectionResult | null>(null);

  useEffect(() => {
    setAppsScriptUrl(settings.appsScriptUrl || '');
  }, [settings.appsScriptUrl]);

  const handleCheckConnection = async () => {
    const normalized = normalizeAppsScriptUrl(appsScriptUrl);
    updateSettings({ appsScriptUrl: normalized });
    if (!normalized) {
      const result: AppsScriptConnectionResult = {
        ok: false,
        message: 'Вкажіть посилання на розгорнутий Apps Script Web App',
      };
      setConnection(result);
      pushToast('warning', result.message);
      return;
    }
    if (!isAppsScriptUrl(normalized)) {
      const result: AppsScriptConnectionResult = {
        ok: false,
        message: 'Посилання має бути https://script.google.com/macros/s/…/exec',
      };
      setConnection(result);
      pushToast('error', result.message);
      return;
    }
    setChecking(true);
    setConnection(null);
    try {
      const result = await checkAppsScriptConnection(normalized);
      setConnection(result);
      pushToast(result.ok ? 'success' : 'error', result.message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Налаштування
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Керування модулями системи, мовою інтерфейсу та темою оформлення
        </p>
      </div>

      {/* Theme & Language */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Тема оформлення</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              За замовчуванням активна темна тема. Вибір зберігається локально.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {settings.theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" />
                Світла
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-indigo-500" />
                Темна
              </>
            )}
          </Button>
        </Card>

        <Card className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Мова інтерфейсу (i18n)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Українська (основна), Російська та Англійська
            </p>
          </div>
          <Select
            value={settings.locale}
            onChange={(e) => {
              updateSettings({ locale: e.target.value as Locale });
              pushToast('info', 'Мову навігації оновлено');
            }}
            className="w-40"
          >
            <option value="uk">Українська</option>
            <option value="ru">Русский</option>
            <option value="en">English</option>
          </Select>
        </Card>
      </div>

      {/* Google Drive via Apps Script */}
      <Card className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500">
            <Link2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Google Диск (Apps Script)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Вставте посилання на розгорнутий Web App. Скрипт створює папку на Google Диску та таблицю з
              п'ятьма вкладками.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            type="url"
            value={appsScriptUrl}
            onChange={(e) => setAppsScriptUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/…/exec"
            aria-label="Посилання Apps Script Web App"
            className="flex-1 font-mono text-xs"
          />
          <Button variant="primary" onClick={handleCheckConnection} disabled={checking}>
            {checking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Перевірка…
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4" />
                Перевірити зв'язок
              </>
            )}
          </Button>
        </div>

        {connection && (
          <div
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              connection.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
            }`}
          >
            {connection.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0">
              <div>{connection.message}</div>
              {connection.ok && connection.data?.spreadsheetUrl && (
                <a
                  href={connection.data.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block underline break-all"
                >
                  Відкрити таблицю на Google Диску
                </a>
              )}
            </div>
          </div>
        )}

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Вкладки (5)
          </h3>
          <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
            {APPS_SCRIPT_TABLES.map((table) => (
              <li key={table.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {table.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{table.description}</div>
                </div>
                <code className="shrink-0 rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                  {table.sheetTitle}
                </code>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* Module Manager */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Менеджер модулів</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Кожен бізнес-модуль ізольований та прив'язаний до своєї вкладки. Вимкнення не порушує інші розділи.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MODULE_REGISTRY.map((mod) => {
            const enabled = isModuleEnabled(settings.enabledModules, mod);
            return (
              <div
                key={mod.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {mod.defaultName}
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    {mod.sheetName ?? 'Core'}
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={mod.core}
                    onChange={(e) => {
                      toggleModule(mod.id, e.target.checked);
                      pushToast('info', `${mod.defaultName}: ${e.target.checked ? 'увімкнено' : 'вимкнено'}`);
                    }}
                    className="sr-only peer"
                  />
                  <div className="h-6 w-10 rounded-full bg-slate-300 dark:bg-slate-700 peer-checked:bg-indigo-600 peer-disabled:opacity-50 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
                </label>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
