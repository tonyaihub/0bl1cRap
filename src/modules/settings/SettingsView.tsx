import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { Locale } from '../../core/types';
import { useApp } from '../../core/appContext';
import { MODULE_REGISTRY, isModuleEnabled } from '../../core/moduleRegistry';
import { Button, Card, Select } from '../../core/ui';
import { GoogleDrivePanel } from '../../components/GoogleDrivePanel';

export function SettingsView() {
  const { settings, updateSettings, toggleModule, toggleTheme, pushToast } = useApp();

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

      {/* Google Drive Integration */}
      <GoogleDrivePanel />

      {/* Module Manager */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Менеджер модулів</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Кожен бізнес-модуль ізольований та прив'язаний до свого аркуша. Вимкнення не порушує інші розділи.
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
