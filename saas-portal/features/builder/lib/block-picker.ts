/** Danh mục khối cho hộp "Thêm khối": nhóm và các kiểu; tên, mô tả, từ khóa tìm nằm ở `builder.picker`. Mã thuần, có test. */
import { BLOCK_DEFINITIONS, type BlockType } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';
import { fold } from './fold';
import { addableTypes } from './builder';

export const GROUP_ORDER = ['start', 'sell', 'content', 'connect'] as const;
export type PickerGroup = (typeof GROUP_ORDER)[number];

export const PICKER: Record<BlockType, PickerGroup> = {
  cta: 'connect',
  header: 'start',
  banner: 'start',
  quick_actions: 'start',
  category_grid: 'sell',
  product_grid: 'sell',
  service_grid: 'sell',
  promotion: 'sell',
  news: 'content',
  partners: 'content',
  benefits: 'content',
  membership: 'connect',
  cta_oa: 'connect',
};

export interface PickerItem {
  type: BlockType;
  label: string;
  description: string;
  variants: readonly string[];
}
export interface PickerSection {
  group: PickerGroup;
  label: string;
  items: PickerItem[];
}

/** Nhóm các loại khối thêm được; `query` lọc theo tên, mô tả, từ khóa (không phân biệt hoa thường và dấu). */
export function pickerSections(query: string, t: T<'builder'>, types: BlockType[] = addableTypes()): PickerSection[] {
  const q = fold(query);
  const sections: PickerSection[] = [];
  for (const group of GROUP_ORDER) {
    const items = types
      .filter((type) => PICKER[type] === group)
      .map((type) => ({ type, label: t(`block.${type}`), description: t(`picker.description.${type}`), variants: BLOCK_DEFINITIONS[type].variants }))
      .filter((i) => !q || fold(`${i.label} ${i.description} ${t(`picker.keywords.${i.type}`)}`).includes(q));
    if (items.length) sections.push({ group, label: t(`picker.group.${group}`), items });
  }
  return sections;
}
