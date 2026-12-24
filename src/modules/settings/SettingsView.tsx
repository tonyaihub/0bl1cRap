import React, { useMemo, useState } from 'react';
import { Plus, Moon, Sun, Eye, EyeOff, Trash2, Pencil } from 'lucide-react';
import { AssetUnit, DictType, DictionaryItem, Locale } from '../../core/types';
import { useApp } from '../../core/appContext';
import { MODULE_REGISTRY, isModuleEnabled } from '../../core/moduleRegistry';
import { Button, Card, ConfirmDialog, Field, Input, Modal, Select, StatusTag } from '../../core/ui';
import { GoogleDrivePanel } from '../../components/GoogleDrivePanel';
import { nowIso, uid } from '../../core/utils';

const DICT_LABELS: Record<DictType, string> = {
  department: 'Відділи',
  roleTitle: 'Посади',
  tag: 'Теги співробітників',
  assetCategory: 'Категорії майна',
  vacationType: 'Типи відпусток',
  actionCategory: 'Категорії дій',
  shiftType: 'Типи зайнятості',
};

const ASSET_UNIT_LABELS: Record<AssetUnit, string> = {
  pcs: 'Штука',
  l: 'Літр',
  kg: 'Кілограм',
  m: 'Метр',
};

export function SettingsView() {
  const { db, settings, can, session, upsertRecord, deleteRecord, updateSettings, toggleModule, toggleTheme, pushToast } = useApp();
  const [dictType, setDictType] = useState<DictType>('department');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DictionaryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DictionaryItem | null>(null);
  const [label, setLabel] = useState('');
  const [key, setKey] = useState('');
  const [color, setColor] = useState('indigo');
  const [unit, setUnit] = useState<AssetUnit>('pcs');

  const perm = can('Dictionaries');

  const items = useMemo(
    () =>
      db.Dictionaries.filter((d) => !d.isArchived && d.dictType === dictType).sort(
        (a, b) => a.sortOrder - b.sortOrder
      ),
    [db.Dictionaries, dictType]
  );

  const openCreateModal = () => {
    setEditingItem(null);
    setLabel('');
    setKey('');
    setColor('indigo');
    setUnit('pcs');
    setModalOpen(true);
  };

  const openEditModal = (item: DictionaryItem) => {
    setEditingItem(item);
    setLabel(item.label);
    setKey(item.key);
    setColor(item.color || 'indigo');
    setUnit(item.unit ?? 'pcs');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const record: DictionaryItem = editingItem
      ? {
          ...editingItem,
          key: key.trim() || label.trim().toLowerCase().replace(/\s+/g, '_'),
          label: label.trim(),
          color,
          ...(dictType === 'assetCategory' ? { unit } : {}),
        }
      : {
          id: uid('dict'),
          dictType,
          key: key.trim() || label.trim().toLowerCase().replace(/\s+/g, '_'),
          label: label.trim(),
          color,
          sortOrder: items.length + 1,
          isActive: true,
          ...(dictType === 'assetCategory' ? { unit } : {}),
          version: 1,
          updatedAt: nowIso(),
          updatedBy: session.email,
          isArchived: false,
        };
    const res = upsertRecord('Dictionaries', record);
    if (res.ok) {
      pushToast('success', editingItem ? 'Елемент довідника оновлено' : 'Елемент довідника додано');
      setEditingItem(null);
      setLabel('');
      setKey('');
      setModalOpen(false);
    }
  };

  const confirmDeleteItem = () => {
    if (!deleteTarget) return;
    const res = deleteRecord('Dictionaries', deleteTarget.id);
    if (res.ok) {
      pushToast('success', `Елемент «${deleteTarget.label}» видалено`);
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Довідники та налаштування
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Керування модулями системи, довідниками, мовою інтерфейсу та темою оформлення
        </p>
      </div>

      {/* Theme & Language */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Тема оформлення</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              За замовчуванням активна темна тема. Вибір зберігається локально.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={toggleTheme}>
            {settings.theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4 text-amber-400" />
                Світла
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-indigo-500" />
                Темна
              </>
            )}
          </Button>
        </Card>

        <Card className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Мова інтерфейсу (i18n)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Українська (основна), Російська та Англійська
            </p>
          </div>
          <Select
            value={settings.locale}
            onChange={(e) => {
              updateSettings({ locale: e.target.value as Locale });
              pushToast('info', 'Мову навігації оновлено');
            }}
            className="w-40"
          >
            <option value="uk">Українська</option>
            <option value="ru">Русский</option>
            <option value="en">English</option>
          </Select>
        </Card>
      </div>

      {/* Google Drive Integration */}
      <GoogleDrivePanel />

      {/* Module Manager */}
      <Card className="p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Менеджер модулів</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Кожен бізнес-модуль ізольований та прив'язаний до свого аркуша. Вимкнення не порушує інші розділи.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MODULE_REGISTRY.map((mod) => {
            const enabled = isModuleEnabled(settings.enabledModules, mod);
            return (
              <div
                key={mod.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {mod.defaultName}
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    {mod.sheetName ?? 'Core'}
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={mod.core}
                    onChange={(e) => {
                      toggleModule(mod.id, e.target.checked);
                      pushToast('info', `${mod.defaultName}: ${e.target.checked ? 'увімкнено' : 'вимкнено'}`);
                    }}
                    className="sr-only peer"
                  />
                  <div className="h-6 w-10 rounded-full bg-slate-300 dark:bg-slate-700 peer-checked:bg-indigo-600 peer-disabled:opacity-50 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
                </label>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Dictionaries CRUD */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(Object.entries(DICT_LABELS) as Array<[DictType, string]>).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDictType(k)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dictType === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          {perm.canCreate && (
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Додати
            </Button>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Назва</th>
                <th className="px-4 py-2.5 font-medium">Ключ</th>
                {dictType === 'assetCategory' && (
                  <th className="px-4 py-2.5 font-medium">Обсяг / од. вим.</th>
                )}
                <th className="px-4 py-2.5 font-medium">Статус</th>
                {(perm.canEdit || perm.canArchive) && <th className="px-4 py-2.5 text-right font-medium">Дії</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{item.label}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{item.key}</td>
                  {dictType === 'assetCategory' && (
                    <td className="px-4 py-2.5">
                      {perm.canEdit ? (
                        <Select
                          value={item.unit ?? 'pcs'}
                          onChange={(e) => {
                            upsertRecord('Dictionaries', { ...item, unit: e.target.value as AssetUnit });
                            pushToast('success', 'Одиницю вимірювання оновлено');
                          }}
                          className="h-8 w-36 text-xs"
                        >
                          {(Object.entries(ASSET_UNIT_LABELS) as Array<[AssetUnit, string]>).map(([uKey, uLabel]) => (
                            <option key={uKey} value={uKey}>
                              {uLabel}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="text-xs text-slate-600 dark:text-slate-300">
                          {ASSET_UNIT_LABELS[item.unit ?? 'pcs']}
                        </span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-2.5">
                    <StatusTag tone={item.isActive ? 'emerald' : 'slate'}>{item.isActive ? 'Активний' : 'Прихований'}</StatusTag>
                  </td>
                  {(perm.canEdit || perm.canArchive) && (
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {perm.canEdit && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(item)}
                              title="Редагувати"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                upsertRecord('Dictionaries', { ...item, isActive: !item.isActive });
                              }}
                              title={item.isActive ? 'Приховати' : 'Показати'}
                            >
                              {item.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </Button>
                          </>
                        )}
                        {(perm.canArchive || perm.canEdit) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(item)}
                            title="Видалити"
                          >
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? `Редагувати «${editingItem.label}»` : `Додати до «${DICT_LABELS[dictType]}»`}
        size="sm"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Назва" required>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} required />
          </Field>
          <Field label="Ключ (латиниця)">
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="auto" />
          </Field>
          {dictType === 'assetCategory' && (
            <Field label="Обсяг / одиниця вимірювання" required>
              <Select value={unit} onChange={(e) => setUnit(e.target.value as AssetUnit)}>
                {(Object.entries(ASSET_UNIT_LABELS) as Array<[AssetUnit, string]>).map(([uKey, uLabel]) => (
                  <option key={uKey} value={uKey}>
                    {uLabel}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Колір">
            <Select value={color} onChange={(e) => setColor(e.target.value)}>
              <option value="indigo">indigo</option>
              <option value="emerald">emerald</option>
              <option value="amber">amber</option>
              <option value="sky">sky</option>
              <option value="rose">rose</option>
              <option value="slate">slate</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              {editingItem ? 'Зберегти' : 'Додати'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Видалити елемент довідника?"
        message={
          deleteTarget
            ? `Елемент «${deleteTarget.label}» буде видалено з довідника «${DICT_LABELS[dictType]}».`
            : ''
        }
        confirmLabel="Видалити"
        danger
        onConfirm={confirmDeleteItem}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
