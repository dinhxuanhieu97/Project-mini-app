import type { Active, Over } from '@dnd-kit/core';
import { translator } from '../../../lib/i18n/messages';
import { newBlock } from './builder';
import { dragText } from './drag-text';

const blocks = (['banner', 'product_grid', 'banner'] as const).map((type, i) => ({ ...newBlock(type, [], 'Luna Spa'), id: `b${i}` }));
const active = { id: 'b2' } as Active;
const over = { id: 'b0' } as Over;

describe('lời đọc khi kéo khối (S413)', () => {
  it('đọc tên khối và vị trí, không đọc mã khối', () => {
    const { announcements: a } = dragText(blocks, translator('vi', 'builder'));
    const name = translator('vi', 'builder')('block.banner');
    expect(a!.onDragStart({ active })).toBe(`Đã nhấc ${name} (vị trí 3).`);
    expect(a!.onDragOver({ active, over })).toBe(`${name} (vị trí 3) đang ở vị trí 1 trên 3.`);
    expect(a!.onDragEnd({ active, over })).toBe(`Đã đặt ${name} (vị trí 3) vào vị trí 1 trên 3.`);
    expect(a!.onDragEnd({ active, over: null })).toBe(a!.onDragCancel({ active, over: null }));
  });

  it('câu hướng dẫn theo ngôn ngữ đang chọn', () => {
    const help = (l: 'vi' | 'en' | 'zh-CN') => dragText(blocks, translator(l, 'builder')).screenReaderInstructions!.draggable;
    expect([help('vi'), help('en'), help('zh-CN')]).toEqual([expect.stringMatching(/^Nhấn phím cách/), expect.stringMatching(/^Press Space/), expect.stringMatching(/^按空格键/)]);
  });
});
