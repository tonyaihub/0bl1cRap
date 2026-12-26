import React, { useState } from 'react';
import { LogIn, Moon, SatelliteDish, ShieldCheck, Sun } from 'lucide-react';
import { useApp } from '../core/appContext';
import { Button, Card } from '../core/ui';

export function LoginView() {
  const { loginWithGoogle, authLoading, settings, toggleTheme } = useApp();
  const [error, setError] = useState('');

  const handleGoogleLogin = async () => {
    setError('');
    const res = await loginWithGoogle();
    if (!res.ok) {
      setError(res.error);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10 text-slate-900 dark:text-slate-100">
      <button
        type="button"
        onClick={toggleTheme}
        title={settings.theme === 'dark' ? 'Перемкнути на світлу тему' : 'Перемкнути на темну тему'}
        aria-label="Перемкнути тему"
        className="absolute top-4 right-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
      >
        {settings.theme === 'dark' ? (
          <Sun className="h-4 w-4 text-amber-400" />
        ) : (
          <Moon className="h-4 w-4 text-indigo-600" />
        )}
      </button>

      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <SatelliteDish className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            ec0.si5
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Серверна база даних персоналу, локацій та обліку робіт
          </p>
        </div>

        <Card className="p-6 sm:p-7 shadow-xl space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="space-y-2 text-center">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Вхід до системи
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Авторизація використовується лише для входу в систему. Доступ до Google Диска або таблиць не запитується.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={authLoading}
            onClick={() => void handleGoogleLogin()}
          >
            <LogIn className="h-4 w-4" />
            {authLoading ? 'Авторизація...' : 'Увійти через Google'}
          </Button>

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
            <span>
              Усі записи зберігаються безпосередньо в хмарній базі даних Firebase Firestore.
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
