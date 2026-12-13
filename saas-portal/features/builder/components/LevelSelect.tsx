'use client';
import { SelectMenu } from '../../../components/ui/SelectMenu';

export type Level<T> = [value: T, label: string];

export const SHADOW_LEVELS: Level<'none' | 'sm' | 'md' | 'lg'>[] = [['none', 'Không'], ['sm', 'Nhẹ'], ['md', 'Vừa'], ['lg', 'Đậm']];
export const RADIUS_LEVELS: Level<number>[] = [[0, 'Vuông'], [8, 'Bo nhẹ'], [16, 'Bo vừa'], [24, 'Bo tròn']];
export const SPACE_LEVELS: Level<number>[] = [[0, 'Sát'], [8, 'Hẹp'], [16, 'Vừa'], [24, 'Rộng']];

/** Chọn bằng tên mức thay vì gõ số. Lựa chọn đầu tiên luôn là "Mặc định". */
export function LevelSelect<T extends string | number>({ label, levels, value, onChange }: { label: string; levels: Level<T>[]; value: T | undefined; onChange: (v: T | undefined) => void }) {
  const known = levels.some(([v]) => v === value);
  return (
    <SelectMenu
      label={label}
      value={value === undefined ? '' : String(value)}
      options={[
        { value: '', label: 'Mặc định' },
        ...levels.map(([v, name]) => ({ value: String(v), label: name })),
        ...(value !== undefined && !known ? [{ value: String(value), label: 'Tùy chỉnh' }] : []),
      ]}
      onChange={(next) => onChange(next === '' ? undefined : (levels.find(([v]) => String(v) === next)?.[0] ?? value))}
    />
  );
}
