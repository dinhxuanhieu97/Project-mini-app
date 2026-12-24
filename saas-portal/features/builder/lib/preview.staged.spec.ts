import { CONTENT_KINDS } from '@saas/schema';
import { toBlockData, type ManageItem } from './preview';

it('xem trước theo bản nháp: có hàng demo chờ xuất bản, không có hàng sắp gỡ (S169)', () => {
  const item = (id: string, over: Partial<ManageItem>): ManageItem => ({ id: `0190a000-0000-7000-8000-00000000000${id}`, title: `Món ${id}`, data: { price: 1000 }, imageUrl: null, sortOrder: 0, visible: true, createdAt: '2026-12-24T00:00:00.000Z', ...over });
  const lists = Object.fromEntries(CONTENT_KINDS.map((k) => [k, []])) as unknown as Parameters<typeof toBlockData>[0];
  const old = item('9', { title: 'Cũ', data: {}, visible: false, staged: 'remove' });
  const data = toBlockData({
    ...lists,
    category: [old],
    product: [item('1', {}), item('2', { staged: 'add' }), item('3', { staged: 'add', visible: false }), item('4', { staged: 'remove' }), item('5', { parentId: old.id })],
  });
  // Món 5 nằm trong danh mục sắp gỡ: xuất bản xong thành chưa phân loại nên vẫn hiện.
  expect(data?.products?.map((p) => p.name)).toEqual(['Món 1', 'Món 2', 'Món 5']);
  expect(data?.categories).toEqual([]);
});
