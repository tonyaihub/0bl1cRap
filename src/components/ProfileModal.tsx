import React from 'react';
import { LogOut, Mail, ShieldCheck } from 'lucide-react';
import { useApp } from '../core/appContext';
import { Avatar, Button, Modal, StatusTag } from '../core/ui';

export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, authUser, isAdmin, logout } = useApp();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Профіль облікового запису"
      subtitle="Дані підключеного акаунта Google"
      size="sm"
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5">
          {authUser?.photoURL ? (
            <img
              src={authUser.photoURL}
              alt={session.fullName}
              className="h-12 w-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              referrerPolicy="no-referrer"
            />
          ) : (
            <Avatar name={session.fullName} size="lg" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {session.fullName}
            </div>
            <div className="mt-1">
              <StatusTag tone={isAdmin ? 'indigo' : 'slate'}>{session.roleName}</StatusTag>
            </div>
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <Mail className="h-4 w-4 text-slate-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Email</div>
              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {session.email}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 p-3 text-slate-600 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              Вхід захищено через Firebase Authentication (Google). Пароль зберігається на боці Google.
            </span>
          </div>
        </div>

        <div className="flex justify-between gap-2 pt-2">
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={() => {
              onClose();
              void logout();
            }}
          >
            <LogOut className="h-4 w-4" />
            Вийти
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Закрити
          </Button>
        </div>
      </div>
    </Modal>
  );
}
