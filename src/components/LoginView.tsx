import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useApp } from '../core/appContext';
import { Button, Card, Field, Input } from '../core/ui';

export function LoginView() {
  const { hasCredentials, login, setupFirstAdmin, settings, toggleTheme } = useApp();

  const isSetupMode = !hasCredentials;
  const [email, setEmail] = useState(isSetupMode ? 'admin@staffsystem.local' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (isSetupMode && password !== confirmPassword) {
      setError('Паролі не збігаються');
      return;
    }

    setSubmitting(true);
    try {
      const res = isSetupMode ? await setupFirstAdmin(email, password) : await login(email, password);
      if (!res.ok) {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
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
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            StaffSystem
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {isSetupMode
              ? 'Задайте email та пароль адміністратора для першого входу'
              : 'Увійдіть до системи за email та паролем'}
          </p>
        </div>

        <Card className="p-6 sm:p-7 shadow-xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <Field label="Email" required>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.local"
                  className="pl-9"
                />
              </div>
            </Field>

            <Field
              label="Пароль"
              required
              hint={isSetupMode ? 'Щонайменше 6 символів' : undefined}
            >
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Введіть пароль"
                  className="pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={showPassword ? 'Сховати пароль' : 'Показати пароль'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            {isSetupMode && (
              <Field label="Підтвердіть пароль" required>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Повторіть пароль"
                    className="pl-9"
                  />
                </div>
              </Field>
            )}

            <Button type="submit" variant="primary" size="lg" className="w-full mt-2" disabled={submitting}>
              {submitting
                ? 'Перевірка...'
                : isSetupMode
                  ? 'Створити та увійти'
                  : 'Увійти'}
            </Button>
          </form>
        </Card>

        {isSetupMode && (
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            Дані зберігаються локально в захищеному вигляді. Змінити email та пароль можна будь-коли в профілі.
          </p>
        )}
      </div>
    </div>
  );
}
