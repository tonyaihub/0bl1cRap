import React, { useState, useEffect, useRef } from 'react';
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
  Plus,
  RefreshCw,
  Sun,
  Moon,
  AlertTriangle,
  Menu,
  X,
  Database,
  LogOut,
  Settings2,
  Layers,
} from 'lucide-react';
import { useApp } from '../core/appContext';
import { MODULE_REGISTRY, isModuleEnabled } from '../core/moduleRegistry';
import { t } from '../core/i18n';
import { Avatar, Button } from '../core/ui';
import { cn, formatShortName, formatTimeShort } from '../core/utils';
import { GlobalSearchModal } from './GlobalSearchModal';
import { QuickCreateModal } from './QuickCreateModal';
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

// Short labels for the mobile bottom tab bar
const SHORT_NAV: Record<string, Record<string, string>> = {
  uk: {
    dashboard: 'Огляд',
    checkin: 'Відмітка',
    employees: 'Персонал',
    shifts: 'Графік',
    assets: 'Майно',
    vacations: 'Відпустки',
    admin: 'Адмін',
    settings: 'Налашт.',
  },
  ru: {
    dashboard: 'Обзор',
    checkin: 'Отметка',
    employees: 'Персонал',
    shifts: 'График',
    assets: 'Имущество',
    vacations: 'Отпуска',
    admin: 'Админ',
    settings: 'Настройки',
  },
  en: {
    dashboard: 'Home',
    checkin: 'Check-in',
    employees: 'Staff',
    shifts: 'Schedule',
    assets: 'Assets',
    vacations: 'Vacations',
    admin: 'Admin',
    settings: 'Settings',
  },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    settings,
    firestoreStatus,
    lastLoadedAt,
    dbError,
    session,
    activeRoute,
    setActiveRoute,
    logout,
    profileModalOpen,
    setProfileModalOpen,
    toggleTheme,
    refreshFromDb,
    can,
    toasts,
    dismissToast,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [dailyShiftOpen, setDailyShiftOpen] = useState(false);
  const openedForRef = useRef<string | null>(null);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const email = session?.email;
    if (!email || email === 'guest@sy5.com') return;
    if (openedForRef.current === email) return;
    const key = `dailyShiftShown:${email}`;
    if (typeof window !== 'undefined' && window.localStorage.getItem(key)) {
      openedForRef.current = email;
      return;
    }
    openedForRef.current = email;
    setDailyShiftOpen(true);
  }, [session?.email]);

  const handleDailyShiftDone = () => {
    const email = session?.email;
    if (email && typeof window !== 'undefined') {
      window.localStorage.setItem(`dailyShiftShown:${email}`, '1');
    }
    setDailyShiftOpen(false);
  };

  const visibleModules = MODULE_REGISTRY.filter((m) => {
    if (m.id === 'checkin') return false;
    if (m.id === 'settings') return false;
    if (!isModuleEnabled(settings.enabledModules, m)) return false;
    if (m.id === 'admin') return can('AdminPanel').canManage;
    if (m.id === 'dashboard') return true;
    return m.permissions.some((p) => can(p).canView);
  });

  const navLabel = (mod: (typeof visibleModules)[number]) =>
    SHORT_NAV[settings.locale]?.[mod.id] ??
    SHORT_NAV.uk[mod.id] ??
    t(settings.locale, mod.nameKey, mod.defaultName);

  const statusDotClass =
    firestoreStatus === 'saving' || firestoreStatus === 'loading'
      ? 'bg-sky-400 animate-pulse'
      : firestoreStatus === 'error'
        ? 'bg-rose-500'
        : 'bg-emerald-500';

  const statusTitle =
    firestoreStatus === 'saving'
      ? 'Збереження...'
      : firestoreStatus === 'loading'
        ? 'Завантаження...'
        : firestoreStatus === 'error'
          ? `Помилка БД${dbError ? `: ${dbError}` : ''}`
          : `Firestore${lastLoadedAt ? ` (${formatTimeShort(lastLoadedAt)})` : ''}`;

  const renderDbIndicator = () => {
    if (firestoreStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-sky-600 dark:text-sky-400">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Збереження...</span>
        </span>
      );
    }
    if (firestoreStatus === 'loading') {
      return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-sky-600 dark:text-sky-400">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Завантаження...</span>
        </span>
      );
    }
    if (firestoreStatus === 'error') {
      return (
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-rose-600 dark:text-rose-400"
          title={dbError ?? ''}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>Помилка БД</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
        <Database className="h-3.5 w-3.5" />
        <span>Firestore {lastLoadedAt ? `(${formatTimeShort(lastLoadedAt)})` : ''}</span>
      </span>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <Layers className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex flex-col">
            <span className="truncate font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              {t(settings.locale, 'appName')}
            </span>
            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">система обліку</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center">
          <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {now.toLocaleTimeString(settings.locale === 'ru' ? 'ru-RU' : settings.locale === 'en' ? 'en-US' : 'uk-UA', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {now.toLocaleDateString(settings.locale === 'ru' ? 'ru-RU' : settings.locale === 'en' ? 'en-US' : 'uk-UA', { day: 'numeric', month: 'long' })}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveRoute('settings');
              setMobileMenuOpen(false);
            }}
            title="Налаштування"
            className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Налаштування"
          >
            <Settings className="h-[18px] w-[18px]" />
          </button>
          <Button
            variant="primary"
            size="sm"
            className="h-9 w-9 p-0"
            onClick={() => {
              setQuickOpen(true);
              setMobileMenuOpen(false);
            }}
            aria-label={t(settings.locale, 'quickCreate')}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <button
            type="button"
            onClick={toggleTheme}
            title={settings.theme === 'dark' ? 'Перемкнути на світлу тему' : 'Перемкнути на темну тему'}
            className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Перемкнути тему"
          >
            {settings.theme === 'dark' ? <Sun className="h-[18px] w-[18px] text-amber-400" /> : <Moon className="h-[18px] w-[18px] text-indigo-600" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 lg:hidden"
            aria-label="Закрити меню"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-3">
        <div className="space-y-1">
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
                  'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium whitespace-nowrap transition-colors lg:py-2.5',
                  isActive
                    ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                )}
              >
                <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive && 'text-indigo-500 dark:text-indigo-400')} />
                <span className="truncate">{t(settings.locale, mod.nameKey, mod.defaultName)}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* DB status & refresh (moved from header) */}
      <div className="shrink-0 px-3 pb-2 pt-1">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
          <span className="min-w-0 flex-1">{renderDbIndicator()}</span>
          <button
            type="button"
            onClick={() => void refreshFromDb()}
            title="Оновити дані з бази Firestore"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Оновити з БД"
          >
            <RefreshCw
              className={cn(
                'h-[18px] w-[18px]',
                (firestoreStatus === 'loading' || firestoreStatus === 'saving') && 'animate-spin'
              )}
            />
          </button>
        </div>
      </div>

      {/* Profile & logout footer */}
      <div className="shrink-0 space-y-2 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            setProfileModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="flex w-full cursor-pointer items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/70"
          title="Відкрити налаштування профілю"
        >
          <Avatar name={session.fullName} size="md" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {formatShortName(session.fullName)}
            </div>
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{session.email}</div>
          </div>
          <Settings2 className="h-4 w-4 shrink-0 text-slate-400" />
        </button>
        <div className="flex items-center gap-2">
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
            className="text-xs text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
            onClick={logout}
            title="Вийти із системи"
          >
            <LogOut className="h-4 w-4" />
            Вийти
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] pt-safe">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white/90 px-2 backdrop-blur dark:border-slate-800/80 dark:bg-slate-950/85 sm:h-16 sm:gap-3 sm:px-5 lg:px-8">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            aria-label="Відкрити меню"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            <span
              className={cn('mx-1 inline-flex h-2 w-2 rounded-full lg:hidden', statusDotClass)}
              title={statusTitle}
            />
          </div>
        </header>

        {/* Content */}
        <main className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-2.5 pb-24 pt-2.5 sm:px-5 sm:pb-28 sm:pt-5 lg:px-8 lg:pb-6">
          <div className="mx-auto w-full max-w-[1440px] flex-1">{children}</div>
          <footer className="mx-auto mt-4 w-full max-w-[1440px] border-t border-slate-200 pt-3 pb-1 text-center text-[11px] text-slate-500 dark:border-slate-800/80 dark:text-slate-400 sm:mt-8 sm:pt-4">
            <div>Created by Tony K.</div>
            <div className="mt-0.5 tabular-nums">© {new Date().getFullYear()}</div>
          </footer>
        </main>

        {/* Mobile bottom navigation */}
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800/80 dark:bg-slate-950/95 lg:hidden">
          <div className="no-scrollbar flex items-stretch overflow-x-auto pb-[env(safe-area-inset-bottom)]">
            {visibleModules.map((mod) => {
              const Icon = ICON_MAP[mod.icon] ?? LayoutDashboard;
              const isActive = activeRoute === mod.route;
              const title = t(settings.locale, mod.nameKey, mod.defaultName);
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveRoute(mod.route)}
                  aria-label={title}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative flex min-w-[72px] flex-1 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 px-1.5 pb-2 pt-2.5 text-[10px] font-semibold transition-colors',
                    isActive
                      ? 'text-indigo-500 dark:text-indigo-400'
                      : 'text-slate-500 active:text-slate-900 dark:text-slate-400 dark:active:text-slate-100'
                  )}
                >
                  {isActive && (
                    <span className="absolute inset-x-4 top-0 h-[3px] rounded-b-full bg-indigo-500" />
                  )}
                  <Icon
                    className={cn(
                      'h-5 w-5',
                      isActive && 'drop-shadow-[0_0_10px_rgba(247,149,58,0.45)]'
                    )}
                  />
                  <span className="max-w-full truncate">{navLabel(mod)}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Global Modals */}
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickCreateModal open={quickOpen} onClose={() => setQuickOpen(false)} />
      <ProfileModal open={profileModalOpen} onClose={() => setProfileModalOpen(false)} />
      <DailyShiftModal open={dailyShiftOpen} onDone={handleDailyShiftDone} />
      <EmployeeModal />

      {/* Toasts */}
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:max-w-sm sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            onClick={() => dismissToast(toast.id)}
            className={cn(
              'pointer-events-auto cursor-pointer rounded-xl border px-4 py-3 text-xs font-medium shadow-lg backdrop-blur-sm sm:py-2.5',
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
