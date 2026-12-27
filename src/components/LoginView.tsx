import React, { useState } from 'react';
import { LogIn, Moon, SatelliteDish, ShieldCheck, Sun } from 'lucide-react';
import { useApp } from '../core/appContext';
import { Button, Card } from '../core/ui';

export function LoginView() {
  const { loginWithGoogle, loginAsTest, authLoading, settings, toggleTheme } = useApp();
  const [error, setError] = useState('');

  const handleGoogleLogin = async () => {
    setError('');
    const res = await loginWithGoogle();
    if (!res.ok) {
      setError(res.error);
    }
  };

  const handleTestLogin = async () => {
    setError('');
    const res = await loginAsTest();
    if (!res.ok) {
      setError(res.error);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center bg-slate-50 px-4 py-10 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <button
        type="button"
        onClick={toggleTheme}
        title={settings.theme === 'dark' ? 'Перемкнути на світлу тему' : 'Перемкнути на темну тему'}
        aria-label="Перемкнути тему"
        className="absolute right-4 top-4 grid h-11 w-11 cursor-pointer place-items-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        {settings.theme === 'dark' ? (
          <Sun className="h-5 w-5 text-amber-400" />
        ) : (
          <Moon className="h-5 w-5 text-indigo-600" />
        )}
      </button>

      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ffb264] via-[#ff9838] to-[#ff8a22] text-[#1c1206] shadow-[0_10px_30px_-10px_rgba(255,150,60,0.6)]">
            <SatelliteDish className="h-7 w-7" />
          </div>
          <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            ec0.si5
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Серверна база даних персоналу, локацій та обліку робіт
          </p>
        </div>

        <Card className="space-y-5 p-5 shadow-xl sm:p-7">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="space-y-2 text-center">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Вхід до системи</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Авторизація використовується лише для входу в систему. Доступ до Google Диска або таблиць не запитується.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={true}
          >
            <LogIn className="h-5 w-5" />
            Увійти через Google (вимкнено)
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            disabled={authLoading}
            onClick={() => void handleTestLogin()}
          >
            {authLoading ? 'Авторизація...' : 'Затестити'}
          </Button>

          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            <span>Усі записи зберігаються безпосередньо в хмарній базі даних Firebase Firestore.</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
