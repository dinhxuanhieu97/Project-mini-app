'use client';
import { useTranslations } from 'use-intl';
import { SelectMenu } from '../../../components/ui/SelectMenu';

/** Một mức: giá trị lưu và khóa tên trong `builder.level`. */
export type Level<V> = [value: V, key: `shadow.${'none' | 'sm' | 'md' | 'lg'}` | `radius.${'none' | 'sm' | 'md' | 'lg'}` | `space.${'none' | 'sm' | 'md' | 'lg'}` | `size.${'sm' | 'md' | 'lg'}` | `border.${'on' | 'off'}`];

export const SHADOW_LEVELS: Level<'none' | 'sm' | 'md' | 'lg'>[] = [['none', 'shadow.none'], ['sm', 'shadow.sm'], ['md', 'shadow.md'], ['lg', 'shadow.lg']];
export const RADIUS_LEVELS: Level<number>[] = [[0, 'radius.none'], [8, 'radius.sm'], [16, 'radius.md'], [24, 'radius.lg']];
export const SPACE_LEVELS: Level<number>[] = [[0, 'space.none'], [8, 'space.sm'], [16, 'space.md'], [24, 'space.lg']];

/** Chọn bằng tên mức thay vì gõ số. Lựa chọn đầu tiên luôn là "Mặc định". */
export function LevelSelect<T extends string | number>({ label, levels, value, onChange }: { label: string; levels: Level<T>[]; value: T | undefined; onChange: (v: T | undefined) => void }) {
  const t = useTranslations('builder');
  const known = levels.some(([v]) => v === value);
  return (
    <SelectMenu
      label={label}
      value={value === undefined ? '' : String(value)}
      options={[
        { value: '', label: t('field.default') },
        ...levels.map(([v, key]) => ({ value: String(v), label: t(`level.${key}`) })),
        ...(value !== undefined && !known ? [{ value: String(value), label: t('field.custom') }] : []),
      ]}
      onChange={(next) => onChange(next === '' ? undefined : (levels.find(([v]) => String(v) === next)?.[0] ?? value))}
    />
  );
}
