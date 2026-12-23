import { BLOCK_DEFINITIONS, BLOCK_TYPES } from '@saas/schema';
import { translator } from '../../../lib/i18n/messages';
import { addableTypes } from './builder';
import { GROUP_ORDER, PICKER, pickerSections } from './block-picker';

const t = translator('vi', 'builder');
const all = (q: string) => pickerSections(q, t).flatMap((s) => s.items.map((i) => i.type));

describe('hộp Thêm khối', () => {
  it('mọi loại khối đều có nhóm và mô tả', () => {
    for (const type of BLOCK_TYPES) {
      expect(GROUP_ORDER).toContain(PICKER[type]);
      expect(t(`picker.description.${type}`).length).toBeGreaterThan(10);
    }
  });
  it('mỗi loại liệt kê mọi kiểu hiển thị để chọn bằng hình', () => {
    for (const s of pickerSections('', t)) for (const i of s.items) expect(i.variants).toEqual(BLOCK_DEFINITIONS[i.type].variants);
  });
  it('không tìm thì liệt kê đủ các loại thêm được, theo nhóm', () => {
    expect(all('').sort()).toEqual(addableTypes().sort());
    expect(pickerSections('', t).map((s) => s.group)).toEqual(GROUP_ORDER);
  });
  it('tìm không phân biệt hoa thường và dấu, theo tên, mô tả hoặc từ khóa', () => {
    expect(all('DANH MUC')).toContain('category_grid');
    expect(all('khuyen mai')).toEqual(['promotion']);
    expect(all('zalo')).toEqual(['cta_oa']);
    expect(all('xyz không có')).toEqual([]);
    expect(pickerSections('xyz không có', t)).toEqual([]);
  });
  it('Portal ở tiếng khác thì tên, mô tả và từ khóa tìm cũng theo tiếng đó', () => {
    const find = (locale: 'en' | 'zh-CN', q: string) => pickerSections(q, translator(locale, 'builder')).flatMap((s) => s.items.map((i) => i.type));
    expect(find('en', 'categor')).toContain('category_grid');
    expect(find('zh-CN', '分类')).toContain('category_grid');
  });
  it('nhóm rỗng thì không hiện', () => {
    expect(pickerSections('', t, ['news']).map((s) => s.label)).toEqual(['Nội dung']);
  });
});
