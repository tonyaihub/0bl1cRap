import React, { useMemo, useState } from 'react';
import { Plus, Search, RotateCcw, Pencil, Trash2, MapPin } from 'lucide-react';
import { Asset, AssetCondition, AssetStatus } from '../../core/types';
import { useApp } from '../../core/appContext';
import { Button, Card, ConfirmDialog, Field, Input, Modal, Select, StatusTag } from '../../core/ui';
import { formatDateRu, formatShortName, nowIso, todayIso, uid } from '../../core/utils';

const STATUS_META: Record<AssetStatus, { label: string; tone: 'emerald' | 'slate' | 'amber' | 'rose' }> = {
  assigned: { label: 'Видано', tone: 'emerald' },
  returned: { label: 'Повернуто', tone: 'slate' },
  maintenance: { label: 'На ремонті / ТО', tone: 'amber' },
  lost: { label: 'Втрачено', tone: 'rose' },
};

const COND_LABELS: Record<AssetCondition, string> = {
  new: 'Нове',
  good: 'Хороший',
  fair: 'Задовільний',
  damaged: 'Пошкоджено',
};

export function AssetsView() {
  const { db, session, can, upsertRecord, deleteRecord, pushToast, getEmployeeName, getLocationName, openEmployeeModal } = useApp();
  const perm = can('Assets');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AssetStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Asset | null>(null);
  const [form, setForm] = useState<Partial<Asset>>({});

  const categories = useMemo(
    () => db.Dictionaries.filter((d) => !d.isArchived && d.dictType === 'assetCategory'),
    [db.Dictionaries]
  );

  const locations = useMemo(
    () => db.Locations.filter((l) => !l.isArchived),
    [db.Locations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.Assets.filter((a) => {
      if (a.isArchived) return false;
      if (perm.scope === 'own' && a.employeeId !== session.employeeId) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.assetName.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        getEmployeeName(a.issuedById ?? '').toLowerCase().includes(q) ||
        getEmployeeName(a.receivedById ?? a.employeeId).toLowerCase().includes(q) ||
        (a.locationId ? getLocationName(a.locationId).toLowerCase().includes(q) : false)
      );
    });
  }, [db.Assets, perm.scope, session.employeeId, statusFilter, search, getEmployeeName, getLocationName]);

  const openCreate = () => {
    setEditing(null);
    const selfId = db.Employees.find((e) => !e.isArchived && e.id === session.employeeId)?.id;
    const firstEmpId = db.Employees.find((e) => !e.isArchived)?.id ?? '';
    setForm({
      employeeId: firstEmpId,
      issuedById: selfId ?? firstEmpId,
      receivedById: firstEmpId,
      locationId: '',
      assetName: '',
      category: categories[0]?.label ?? 'Електроінструмент',
      serialNumber: '',
      assignedAt: todayIso(),
      returnedAt: '',
      condition: 'new',
      status: 'assigned',
    });
    setModalOpen(true);
  };

  const openEdit = (asset: Asset) => {
    setEditing(asset);
    setForm({ ...asset, locationId: asset.locationId ?? '' });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const record: Asset = editing
      ? { ...editing, ...(form as Asset), locationId: form.locationId ?? '' }
      : {
          id: uid('ast'),
          employeeId: form.receivedById ?? '',
          issuedById: form.issuedById ?? '',
          receivedById: form.receivedById ?? '',
          locationId: form.locationId ?? '',
          assetName: form.assetName ?? '',
          category: form.category ?? '',
          serialNumber: form.serialNumber ?? '',
          assignedAt: form.assignedAt ?? todayIso(),
          returnedAt: form.returnedAt ?? '',
          condition: (form.condition as AssetCondition) ?? 'good',
          status: (form.status as AssetStatus) ?? 'assigned',
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };
    const res = upsertRecord('Assets', record);
    if (res.ok) {
      pushToast('success', editing ? 'Актив оновлено' : 'Актив додано');
      setModalOpen(false);
    }
  };

  const markReturned = (asset: Asset) => {
    upsertRecord('Assets', { ...asset, status: 'returned', returnedAt: todayIso() });
    pushToast('success', `${asset.assetName} позначено як повернутий`);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('Assets', deleteTarget.id);
    if (res.ok) {
      pushToast('success', `Актив «${deleteTarget.assetName}» видалено`);
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:items-end sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Майно</h1>
          <p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block sm:text-sm">
            Облік техніки, інструменту, палива etc.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {perm.canCreate && (
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Видати актив
            </Button>
          )}
        </div>
      </div>

      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Назва, серійний номер, співробітник..." className="pl-9" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | AssetStatus)}>
            <option value="all">Усі статуси</option>
            {Object.entries(STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {/* Mobile card list */}
      <Card className="overflow-hidden sm:hidden">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Активів не знайдено
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((a) => (
              <div key={a.id} className="space-y-2 px-3 py-2.5 sm:px-4 sm:py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {a.assetName}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{a.serialNumber || '—'}</span> · {a.category}
                    </div>
                  </div>
                  <StatusTag tone={STATUS_META[a.status].tone}>{STATUS_META[a.status].label}</StatusTag>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <div className="truncate">
                    <span className="text-slate-500 dark:text-slate-500">Видав: </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {a.issuedById ? getEmployeeName(a.issuedById) : '—'}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-slate-500 dark:text-slate-500">Прийняв: </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {a.receivedById || a.employeeId ? getEmployeeName(a.receivedById || a.employeeId) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{a.locationId ? getLocationName(a.locationId) : '—'}</span>
                  </div>
                  <div className="tabular-nums">
                    {formatDateRu(a.assignedAt)} → {a.returnedAt ? formatDateRu(a.returnedAt) : '—'}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Стан: {COND_LABELS[a.condition]}
                  </span>
                  {(perm.canEdit || perm.canArchive) && (
                    <div className="flex items-center gap-1">
                      {perm.canEdit && a.status === 'assigned' && (
                        <Button variant="ghost" size="sm" onClick={() => markReturned(a)} title="Позначити повернення" aria-label="Позначити повернення">
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                      )}
                      {perm.canEdit && (
                        <Button variant="ghost" size="sm" onClick={() => openEdit(a)} title="Редагувати" aria-label="Редагувати">
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {perm.canArchive && (
                        <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(a)} title="Видалити" aria-label="Видалити">
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="hidden overflow-hidden sm:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Найменування / S/N</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Категорія</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Видав</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Прийняв</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Локація</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Видано / Повернуто</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Стан</th>
                <th className="px-3 py-2 sm:px-4 sm:py-3 font-medium">Статус</th>
                {(perm.canEdit || perm.canArchive) && <th className="px-3 py-2 sm:px-4 sm:py-3 text-right font-medium">Дії</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35">
                  <td className="px-3 py-2 sm:px-4 sm:py-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{a.assetName}</div>
                    <div className="text-xs font-mono text-slate-500">{a.serialNumber || '—'}</div>
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-600 dark:text-slate-300">{a.category}</td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                    {a.issuedById ? (
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(a.issuedById ?? '')}
                        className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left"
                      >
                        {getEmployeeName(a.issuedById)}
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                    {a.receivedById || a.employeeId ? (
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(a.receivedById || a.employeeId)}
                        className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer text-left"
                      >
                        {getEmployeeName(a.receivedById || a.employeeId)}
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-600 dark:text-slate-300">
                    {a.locationId ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                        <span>{getLocationName(a.locationId)}</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    {formatDateRu(a.assignedAt)} / {a.returnedAt ? formatDateRu(a.returnedAt) : '—'}
                  </td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3 text-xs text-slate-600 dark:text-slate-300">{COND_LABELS[a.condition]}</td>
                  <td className="px-3 py-2 sm:px-4 sm:py-3">
                    <StatusTag tone={STATUS_META[a.status].tone}>{STATUS_META[a.status].label}</StatusTag>
                  </td>
                  {(perm.canEdit || perm.canArchive) && (
                    <td className="px-3 py-2 sm:px-4 sm:py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {perm.canEdit && a.status === 'assigned' && (
                          <Button variant="ghost" size="sm" onClick={() => markReturned(a)} title="Позначити повернення">
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {perm.canEdit && (
                          <Button variant="ghost" size="sm" onClick={() => openEdit(a)} title="Редагувати">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {perm.canArchive && (
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(a)} title="Видалити">
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Редагувати актив' : 'Видати майно'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Field label="Найменування" required>
                <Input value={form.assetName ?? ''} onChange={(e) => setForm({ ...form, assetName: e.target.value })} required />
              </Field>
            </div>
            <Field label="Категорія" required>
              <Select value={form.category ?? ''} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {categories.map((c) => (
                  <option key={c.id} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Серійний номер">
              <Input value={form.serialNumber ?? ''} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} />
            </Field>
            <Field label="Видав">
              <Select value={form.issuedById ?? ''} onChange={(e) => setForm({ ...form, issuedById: e.target.value })}>
                <option value="">— не вказано —</option>
                {db.Employees.filter((e) => !e.isArchived).map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatShortName(e.fullName)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Прийняв">
              <Select
                value={form.receivedById ?? form.employeeId ?? ''}
                onChange={(e) =>
                  setForm({ ...form, receivedById: e.target.value, employeeId: e.target.value })
                }
              >
                <option value="">— не вказано —</option>
                {db.Employees.filter((e) => !e.isArchived).map((e) => (
                  <option key={e.id} value={e.id}>
                    {formatShortName(e.fullName)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Локація">
              <Select value={form.locationId ?? ''} onChange={(e) => setForm({ ...form, locationId: e.target.value })}>
                <option value="">Без локації</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Стан">
              <Select value={form.condition ?? 'good'} onChange={(e) => setForm({ ...form, condition: e.target.value as AssetCondition })}>
                {Object.entries(COND_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Дата видачі">
              <Input type="date" value={form.assignedAt ?? ''} onChange={(e) => setForm({ ...form, assignedAt: e.target.value })} />
            </Field>
            <Field label="Статус">
              <Select value={form.status ?? 'assigned'} onChange={(e) => setForm({ ...form, status: e.target.value as AssetStatus })}>
                {Object.entries(STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div>
              {editing && perm.canArchive && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setModalOpen(false);
                    setDeleteTarget(editing);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Видалити
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Скасувати
              </Button>
              <Button type="submit" variant="primary">
                Зберегти
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити актив?"
        message={
          deleteTarget
            ? `Запис «${deleteTarget.assetName}»${deleteTarget.serialNumber ? ` (S/N: ${deleteTarget.serialNumber})` : ''} буде видалено. Копія збережеться в журналі змін.`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
