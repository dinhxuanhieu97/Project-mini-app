import { BLOCK_TYPES } from '@saas/schema';
import { addableTypes } from './builder';
import { GROUP_ORDER, PICKER, pickerSections } from './block-picker';

const all = (q: string) => pickerSections(q).flatMap((s) => s.items.map((i) => i.type));

describe('hộp Thêm khối', () => {
  it('mọi loại khối đều có nhóm, mô tả và hình phác', () => {
    for (const t of BLOCK_TYPES) {
      expect(GROUP_ORDER).toContain(PICKER[t].group);
      expect(PICKER[t].description.length).toBeGreaterThan(10);
      expect(PICKER[t].sketch.length).toBeGreaterThan(0);
      for (const [x, y, w, h] of PICKER[t].sketch) expect(x + w <= 60 && y + h <= 40 && w > 0 && h > 0).toBe(true);
    }
  });
  it('không tìm thì liệt kê đủ các loại thêm được, theo nhóm', () => {
    expect(all('').sort()).toEqual(addableTypes().sort());
    expect(pickerSections('').map((s) => s.group)).toEqual(GROUP_ORDER);
  });
  it('tìm không phân biệt hoa thường và dấu, theo tên, mô tả hoặc từ khóa', () => {
    expect(all('DANH MUC')).toContain('category_grid');
    expect(all('khuyen mai')).toEqual(['promotion']);
    expect(all('zalo')).toEqual(['cta_oa']);
    expect(all('xyz không có')).toEqual([]);
    expect(pickerSections('xyz không có')).toEqual([]);
  });
  it('nhóm rỗng thì không hiện', () => {
    expect(pickerSections('', ['news']).map((s) => s.group)).toEqual(['Nội dung']);
  });
});
