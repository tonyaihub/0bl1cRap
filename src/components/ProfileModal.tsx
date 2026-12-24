import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useApp } from '../core/appContext';
import { Avatar, Button, Field, Input, Modal } from '../core/ui';

export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, updateProfileCredentials, pushToast } = useApp();

  const [email, setEmail] = useState(session.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setEmail(session.email);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
    }
  }, [open, session.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!currentPassword) {
      setError('Введіть поточний пароль для підтвердження змін');
      return;
    }

    if (newPassword && newPassword !== confirmPassword) {
      setError('Новий пароль і підтвердження не збігаються');
      return;
    }

    setSaving(true);
    try {
      const res = await updateProfileCredentials({
        currentPassword,
        newEmail: email,
        newPassword: newPassword || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      pushToast('success', newPassword ? 'Email і пароль оновлено' : 'Email профілю оновлено');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Профіль облікового запису"
      subtitle="Редагування email та пароля для входу"
      size="sm"
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5">
          <Avatar name={session.fullName} size="lg" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{session.fullName}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{session.roleName}</div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <Field label="Email для входу" required>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-9"
              />
            </div>
          </Field>

          <Field label="Поточний пароль" required hint="Обов'язковий для збереження змін">
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Введіть поточний пароль"
                className="pl-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="absolute right-2.5 top-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label={showPasswords ? 'Сховати паролі' : 'Показати паролі'}
              >
                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-3">
            <Field label="Новий пароль" hint="Залиште порожнім, якщо змінювати пароль не потрібно (щонайменше 6 символів)">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Новий пароль"
                  className="pl-9"
                />
              </div>
            </Field>

            {newPassword.length > 0 && (
              <Field label="Підтвердження нового пароля" required>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Повторіть новий пароль"
                    className="pl-9"
                  />
                </div>
              </Field>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Збереження...' : 'Зберегти'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
