import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardCheck,
  Users,
  CalendarDays,
  Package,
  Palmtree,
  History,
  ShieldCheck,
  Settings,
  Search,
  Plus,
  RefreshCw,
  Sun,
  Moon,
  AlertTriangle,
  Menu,
  X,
  CheckCircle2,
  CloudOff,
  LogOut,
  Settings2,
} from 'lucide-react';
import { useApp } from '../core/appContext';
import { MODULE_REGISTRY, isModuleEnabled } from '../core/moduleRegistry';
import { t } from '../core/i18n';
import { Avatar, Button } from '../core/ui';
import { cn, formatShortName, formatTimeShort, todayIso } from '../core/utils';
import { hasSeenDailyShiftPrompt, markDailyShiftPromptSeen } from '../core/shiftTypes';
import { GlobalSearchModal } from './GlobalSearchModal';
import { QuickCreateModal } from './QuickCreateModal';
import { ConflictModal } from './ConflictModal';
import { ProfileModal } from './ProfileModal';
import { DailyShiftModal } from './DailyShiftModal';
import { EmployeeModal } from './EmployeeModal';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  ClipboardCheck,
  Users,
  CalendarDays,
  Package,
  Palmtree,
  History,
  ShieldCheck,
  Settings,
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    settings,
    syncState,
    session,
    activeRoute,
    setActiveRoute,
    logout,
    profileModalOpen,
    setProfileModalOpen,
    toggleTheme,
    syncNow,
    can,
    toasts,
    dismissToast,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [dailyShiftOpen, setDailyShiftOpen] = useState(false);

  const today = todayIso();
  useEffect(() => {
    if (!hasSeenDailyShiftPrompt(session.employeeId, today)) {
      setDailyShiftOpen(true);
    }
  }, [session.employeeId, today]);

  const handleDailyShiftDone = () => {
    markDailyShiftPromptSeen(session.employeeId, today);
    setDailyShiftOpen(false);
  };

  const visibleModules = MODULE_REGISTRY.filter((m) => {
    if (m.id === 'checkin') return false;
    if (!isModuleEnabled(settings.enabledModules, m)) return false;
    if (m.id === 'admin') return can('AdminPanel').canManage;
    if (m.id === 'dashboard' || m.id === 'settings') return true;
    return m.permissions.some((p) => can(p).canView);
  });

  const renderSyncIndicator = () => {
    if (syncState.status === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-sky-600 dark:text-sky-400 whitespace-nowrap">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span className="hidden lg:inline">{t(settings.locale, 'syncing')}</span>
        </span>
      );
    }
    if (syncState.status === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 whitespace-nowrap" title={syncState.lastError ?? ''}>
          <AlertTriangle className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">{t(settings.locale, 'syncError')}</span>
        </span>
      );
    }
    if (syncState.status === 'queued') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 whitespace-nowrap tabular-nums">
          <CloudOff className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">
            {t(settings.locale, 'queued')} ({syncState.pendingCount})
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 whitespace-nowrap tabular-nums">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">
          {t(settings.locale, 'synced')} {syncState.lastSyncedAt ? `(${formatTimeShort(syncState.lastSyncedAt)})` : ''}
        </span>
      </span>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          {t(settings.locale, 'appName')}
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Закрити меню"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleModules.map((mod) => {
          const Icon = ICON_MAP[mod.icon] ?? LayoutDashboard;
          const isActive = activeRoute === mod.route;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => {
                setActiveRoute(mod.route);
                setMobileMenuOpen(false);
              }}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                isActive
                  ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{t(settings.locale, mod.nameKey, mod.defaultName)}</span>
            </button>
          );
        })}
      </nav>

      {/* Profile & logout footer */}
      <div className="border-t border-slate-200 dark:border-slate-800 p-3 space-y-2">
        <button
          type="button"
          onClick={() => {
            setProfileModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          title="Відкрити налаштування профілю"
        >
          <Avatar name={session.fullName} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {formatShortName(session.fullName)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{session.email}</div>
          </div>
          <Settings2 className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            className="flex-1 text-xs"
            onClick={() => {
              setProfileModalOpen(true);
              setMobileMenuOpen(false);
            }}
          >
            Профіль
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            onClick={logout}
            title="Вийти із системи"
          >
            <LogOut className="h-3.5 w-3.5" />
            Вийти
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0">{sidebarContent}</aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/70" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 w-64 max-w-[82vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Відкрити меню"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-3 py-1.5 text-sm text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 transition-colors cursor-pointer sm:w-64 md:w-80"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate hidden sm:inline">{t(settings.locale, 'searchPlaceholder')}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {renderSyncIndicator()}

            {syncState.conflicts.length > 0 && (
              <Button variant="danger" size="sm" onClick={() => setConflictOpen(true)}>
                <AlertTriangle className="h-3.5 w-3.5" />
                Конфлікт ({syncState.conflicts.length})
              </Button>
            )}

            <button
              type="button"
              onClick={() => void syncNow()}
              title={t(settings.locale, 'syncNow')}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
              aria-label="Синхронізувати зараз"
            >
              <RefreshCw className={cn('h-4 w-4', syncState.status === 'syncing' && 'animate-spin')} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={settings.theme === 'dark' ? 'Перемкнути на світлу тему' : 'Перемкнути на темну тему'}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer"
              aria-label="Перемкнути тему"
            >
              {settings.theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
            </button>

            <Button variant="primary" size="sm" onClick={() => setQuickOpen(true)}>
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">{t(settings.locale, 'quickCreate')}</span>
            </Button>
          </div>
        </header>

        {/* Content */}
        <main className="flex flex-1 flex-col overflow-y-auto px-4 pt-6 pb-4 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px] flex-1">{children}</div>
          <footer className="mx-auto mt-10 w-full max-w-[1440px] border-t border-slate-200 dark:border-slate-800/80 pt-4 pb-1 text-center text-xs text-slate-500 dark:text-slate-400">
            <div>Created by Tony K.</div>
            <div className="mt-0.5 tabular-nums">© {new Date().getFullYear()}</div>
          </footer>
        </main>
      </div>

      {/* Global Modals */}
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickCreateModal open={quickOpen} onClose={() => setQuickOpen(false)} />
      <ConflictModal open={conflictOpen} onClose={() => setConflictOpen(false)} />
      <ProfileModal open={profileModalOpen} onClose={() => setProfileModalOpen(false)} />
      <DailyShiftModal open={dailyShiftOpen} onDone={handleDailyShiftDone} />
      <EmployeeModal />

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            onClick={() => dismissToast(toast.id)}
            className={cn(
              'cursor-pointer rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-sm',
              toast.type === 'success' && 'border-emerald-500/30 bg-emerald-950/90 text-emerald-200',
              toast.type === 'error' && 'border-rose-500/30 bg-rose-950/90 text-rose-200',
              toast.type === 'warning' && 'border-amber-500/30 bg-amber-950/90 text-amber-200',
              toast.type === 'info' && 'border-slate-700 bg-slate-900/95 text-slate-200'
            )}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
