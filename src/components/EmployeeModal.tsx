import React, { useMemo } from 'react';
import { Cake, Mail, MapPin, Phone, Settings2, Shield, StickyNote, UserCheck } from 'lucide-react';
import { useApp } from '../core/appContext';
import { EmployeeStatus } from '../core/types';
import { Avatar, Button, Modal, StatusTag } from '../core/ui';
import { formatDateRu, todayIso } from '../core/utils';

const STATUS_META: Record<EmployeeStatus, { label: string; tone: 'emerald' | 'amber' | 'rose' | 'sky' | 'slate' }> = {
  active: { label: 'Активний', tone: 'emerald' },
  vacation: { label: 'У відпустці', tone: 'sky' },
  sick: { label: 'Лікарняний', tone: 'amber' },
  business_trip: { label: 'Відрядження', tone: 'sky' },
  inactive: { label: 'Неактивний', tone: 'slate' },
  dismissed: { label: 'Звільнений', tone: 'rose' },
};

export function EmployeeModal() {
  const {
    db,
    session,
    employeeModalId,
    closeEmployeeModal,
    setProfileModalOpen,
    getLocationName,
    getActionName,
  } = useApp();

  const today = todayIso();

  const emp = useMemo(
    () => (employeeModalId ? db.Employees.find((e) => e.id === employeeModalId) ?? null : null),
    [db.Employees, employeeModalId]
  );

  const systemRoleName = useMemo(() => {
    if (!emp) return null;
    const ur = db.UsersRoles.find((u) => !u.isArchived && u.employeeId === emp.id);
    if (!ur) return null;
    const rp = db.RolePermissions.find((p) => !p.isArchived && p.roleKey === ur.systemRole);
    return rp?.roleName ?? ur.systemRole;
  }, [db.UsersRoles, db.RolePermissions, emp]);

  const todayShift = useMemo(() => {
    if (!emp) return null;
    return (
      db.Shifts.find((s) => !s.isArchived && s.employeeId === emp.id && s.date === today) ?? null
    );
  }, [db.Shifts, emp, today]);

  const activeAssignment = useMemo(() => {
    if (!emp) return null;
    return (
      db.LocationAssignments.find(
        (la) =>
          !la.isArchived &&
          la.employeeId === emp.id &&
          la.status !== 'completed' &&
          la.startDate <= today &&
          (!la.endDate || la.endDate >= today)
      ) ?? null
    );
  }, [db.LocationAssignments, emp, today]);

  const activeVacation = useMemo(() => {
    if (!emp) return null;
    return (
      db.Vacations.find(
        (v) =>
          !v.isArchived &&
          v.employeeId === emp.id &&
          v.status !== 'cancelled' &&
          v.startDate <= today &&
          today <= v.endDate
      ) ?? null
    );
  }, [db.Vacations, emp, today]);

  if (!emp) return null;

  const isSelf = emp.id === session.employeeId;
  const st = STATUS_META[emp.status] ?? STATUS_META.active;
  const currentLocationId = todayShift?.locationId || activeAssignment?.locationId || '';
  const todayActionLabel = todayShift?.shiftType ? getActionName(todayShift.shiftType) : '—';

  return (
    <Modal open={Boolean(emp)} onClose={closeEmployeeModal} title="Картка співробітника" size="md">
      <div className="space-y-5">
        {/* Header with full name */}
        <div className="flex items-start gap-4">
          <Avatar name={emp.fullName} size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {emp.fullName}
            </h2>
            {(emp.rank || emp.callsign) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium">
                {emp.rank && (
                  <span className="text-slate-700 dark:text-slate-300">
                    Звання: <strong className="font-semibold text-slate-900 dark:text-slate-100">{emp.rank}</strong>
                  </span>
                )}
                {emp.callsign && (
                  <span className="text-indigo-600 dark:text-indigo-400">
                    Позивний: {emp.callsign}
                  </span>
                )}
              </div>
            )}
            <div className="text-sm text-slate-600 dark:text-slate-400">{emp.roleTitle || 'Співробітник'}</div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <StatusTag tone={st.tone}>{st.label}</StatusTag>
              {systemRoleName && (
                <StatusTag tone="indigo">
                  <Shield className="mr-1 h-3 w-3 inline" />
                  {systemRoleName}
                </StatusTag>
              )}
              {isSelf && <StatusTag tone="slate">Це ви</StatusTag>}
            </div>
          </div>
        </div>

        {/* Contact details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Mail className="h-3.5 w-3.5" />
              Email
            </div>
            <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {emp.email ? (
                <a href={`mailto:${emp.email}`} className="hover:underline text-indigo-600 dark:text-indigo-400">
                  {emp.email}
                </a>
              ) : (
                '—'
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Phone className="h-3.5 w-3.5" />
              Телефон
            </div>
            <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {emp.phone ? (
                <a href={`tel:${emp.phone}`} className="hover:underline">
                  {emp.phone}
                </a>
              ) : (
                '—'
              )}
            </div>
          </div>

          {emp.birthDate && (
            <div className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Cake className="h-3.5 w-3.5" />
                День народження
              </div>
              <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDateRu(emp.birthDate)}
              </div>
            </div>
          )}
        </div>

        {/* Current assignment / today */}
        {(currentLocationId || todayActionLabel !== '—' || activeVacation) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
              Сьогодні ({formatDateRu(today)})
            </div>
            {activeVacation ? (
              <div className="text-xs text-sky-700 dark:text-sky-300">
                У відпустці: {formatDateRu(activeVacation.startDate)} — {formatDateRu(activeVacation.endDate)}
              </div>
            ) : (
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                {currentLocationId && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      Локація:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {getLocationName(currentLocationId)}
                      </strong>
                    </span>
                  </div>
                )}
                {todayActionLabel !== '—' && (
                  <div>
                    Вид робіт:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">{todayActionLabel}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Notes */}
        {emp.notes && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <StickyNote className="h-3.5 w-3.5" />
              Нотатки
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{emp.notes}</p>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          {isSelf && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                closeEmployeeModal();
                setProfileModalOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Налаштування профілю
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={closeEmployeeModal}>
            Закрити
          </Button>
        </div>
      </div>
    </Modal>
  );
}
