import { DefaultLocationType, DictionaryItem } from './types';
import { ACTION_COLOR_STYLES } from './utils';

export interface LocationTypeOption {
  key: string;
  label: string;
  color: string;
  cls: string;
  isActive: boolean;
}

export const DEFAULT_LOCATION_TYPES: Array<{
  id: string;
  key: DefaultLocationType;
  label: string;
  color: string;
  sortOrder: number;
}> = [
  { id: 'loct-workshop', key: 'workshop', label: 'Цех', color: 'indigo', sortOrder: 1 },
  { id: 'loct-warehouse', key: 'warehouse', label: 'Склад', color: 'sky', sortOrder: 2 },
  { id: 'loct-office', key: 'office', label: 'Офіс', color: 'emerald', sortOrder: 3 },
  { id: 'loct-field', key: 'field', label: 'Виїзна група', color: 'amber', sortOrder: 4 },
  { id: 'loct-remote', key: 'remote', label: 'Дистанційно', color: 'slate', sortOrder: 5 },
];

export function getLocationTypeDefinitions(dictionaries: DictionaryItem[]): LocationTypeOption[] {
  const items = dictionaries
    .filter((d) => !d.isArchived && d.dictType === 'locationType')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  if (items.length === 0) {
    return DEFAULT_LOCATION_TYPES.map((d) => ({
      key: d.key,
      label: d.label,
      color: d.color,
      cls: ACTION_COLOR_STYLES[d.color] ?? ACTION_COLOR_STYLES.slate,
      isActive: true,
    }));
  }

  return items.map((d) => ({
    key: d.key,
    label: d.label,
    color: d.color || 'slate',
    cls: ACTION_COLOR_STYLES[d.color] ?? ACTION_COLOR_STYLES.slate,
    isActive: d.isActive,
  }));
}

export function getLocationTypeLabel(typeKey: string, dictionaries: DictionaryItem[]): string {
  if (!typeKey) return '—';
  const fromDict = dictionaries.find(
    (d) => !d.isArchived && d.dictType === 'locationType' && d.key === typeKey
  );
  if (fromDict) return fromDict.label;
  const fromDefault = DEFAULT_LOCATION_TYPES.find((d) => d.key === typeKey);
  if (fromDefault) return fromDefault.label;
  return typeKey;
}

export function getLocationTypeOption(typeKey: string, dictionaries: DictionaryItem[]): LocationTypeOption | undefined {
  return getLocationTypeDefinitions(dictionaries).find((d) => d.key === typeKey);
}
