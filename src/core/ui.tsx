import React, { useEffect } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { cn, getAvatarTone, getInitials } from './utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const MODAL_SIZES = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-xl',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  '2xl': 'sm:max-w-6xl',
};

const CLOSE_BTN =
  'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100 sm:h-9 sm:w-9 cursor-pointer';

export function Modal({ open, onClose, title, subtitle, size = 'md', children, footer }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border-t border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:max-h-[88dvh] sm:rounded-3xl sm:border',
          MODAL_SIZES[size]
        )}
      >
        {/* Bottom-sheet grabber (mobile only) */}
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex shrink-0 items-start justify-between gap-3 px-4 pb-3 pt-3 sm:px-6 sm:pb-4 sm:pt-5">
          <div className="min-w-0">
            {title && (
              <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">{subtitle}</p>
            )}
          </div>
          <button type="button" onClick={onClose} className={CLOSE_BTN} aria-label="Закрити">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-5 sm:px-6">{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-col-reverse items-stretch gap-2 border-t border-slate-200 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-end sm:px-6 sm:pb-4 sm:pt-4 [&>button]:w-full sm:[&>button]:w-auto">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  titlePrefix?: React.ReactNode;
  subtitle?: string;
  widthClass?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  titlePrefix,
  subtitle,
  widthClass = 'sm:max-w-2xl',
  headerRight,
  children,
  footer,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative z-10 flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] border-t border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:h-full sm:rounded-none sm:border-l sm:border-t-0',
          widthClass
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex shrink-0 items-start justify-between gap-3 px-4 pb-3 pt-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg">
              {titlePrefix && <span className="mt-1 shrink-0">{titlePrefix}</span>}
              <span className="truncate">{title}</span>
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">{subtitle}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerRight}
            <button type="button" onClick={onClose} className={CLOSE_BTN} aria-label="Закрити">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-6 sm:py-5">{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-col-reverse items-stretch gap-2 border-t border-slate-200 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-end sm:px-6 sm:pb-4 sm:pt-4 [&>button]:w-full sm:[&>button]:w-auto">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({ variant = 'secondary', size = 'md', className, ...rest }: ButtonProps) {
  const base =
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:pointer-events-none disabled:opacity-50';
  const variants = {
    primary:
      'bg-gradient-to-r from-[#ffb264] via-[#ff9838] to-[#ff8a22] font-semibold text-[#1c1206] shadow-[0_8px_24px_-10px_rgba(255,150,60,0.65)] hover:brightness-105',
    secondary:
      'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:bg-slate-700/70',
    danger:
      'border border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-400',
    ghost:
      'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100',
  };
  const sizes = {
    sm: 'min-h-10 px-3.5 text-xs sm:min-h-9 sm:px-3',
    md: 'min-h-11 px-4 text-sm sm:min-h-10',
    lg: 'min-h-12 px-5 text-sm sm:text-base',
  };
  return <button className={cn(base, variants[variant], sizes[size], className)} {...rest} />;
}

const CONTROL_BASE =
  'w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 dark:border-slate-700/70 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 sm:min-h-10 sm:text-sm';

export function Input({ className, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(CONTROL_BASE, className)} {...rest} />;
}

export function Select({ className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(CONTROL_BASE, className)} {...rest} />;
}

export function Textarea({ className, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(CONTROL_BASE, 'py-2.5 sm:py-2', className)} {...rest} />;
}

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

export function StatusTag({
  tone,
  children,
}: {
  tone: 'emerald' | 'amber' | 'rose' | 'sky' | 'indigo' | 'slate';
  children: React.ReactNode;
}) {
  const styles = {
    emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/25',
    rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/25',
    sky: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/25',
    indigo: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/25',
    slate: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/25',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        styles[tone]
      )}
    >
      {children}
    </span>
  );
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = {
    sm: 'h-8 w-8 text-[11px]',
    md: 'h-9 w-9 text-xs',
    lg: 'h-12 w-12 text-sm',
  };
  return (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full border font-semibold',
        sizes[size],
        getAvatarTone(name)
      )}
      title={name}
    >
      {getInitials(name)}
    </span>
  );
}

export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  const visible = names.slice(0, max);
  const extra = names.length - visible.length;
  return (
    <div className="flex items-center -space-x-2">
      {visible.map((name, i) => (
        <span key={`${name}-${i}`} className="rounded-full ring-2 ring-white dark:ring-slate-900">
          <Avatar name={name} size="sm" />
        </span>
      ))}
      {extra > 0 && (
        <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-slate-300 bg-slate-100 px-1.5 text-[11px] font-semibold tabular-nums text-slate-700 ring-2 ring-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-900">
          +{extra}
        </span>
      )}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Підтвердити',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Скасувати
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        {danger && (
          <div className="shrink-0 rounded-xl bg-rose-500/15 p-2 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
        )}
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{message}</p>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700/80">
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400 sm:text-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Card({ className, children, onClick }: { className?: string; children: React.ReactNode; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'rounded-2xl border border-slate-200 bg-white dark:border-slate-800/80 dark:bg-slate-900',
        onClick &&
          'cursor-pointer transition-colors hover:border-indigo-500/50 active:bg-slate-50 dark:hover:border-indigo-400/50 dark:active:bg-slate-800/60',
        className
      )}
    >
      {children}
    </div>
  );
}
