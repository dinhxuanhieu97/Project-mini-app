import { countStatus, hiddenByCategory, inView } from './status';

describe('trạng thái sản phẩm (S396)', () => {
  const on = { visible: true };
  const off = { visible: false };
  it('đếm và lọc theo trạng thái; thùng rác đếm riêng, không tính vào Tất cả', () => {
    expect(countStatus([on, on, off], 4)).toEqual({ all: 3, published: 2, draft: 1, trash: 4 });
    expect([on, off].filter(inView('all'))).toHaveLength(2);
    expect([on, off].filter(inView('published'))).toEqual([on]);
    expect([on, off].filter(inView('draft'))).toEqual([off]);
  });
  it('danh mục hoặc danh mục cha đang ẩn thì khách chưa thấy sản phẩm', () => {
    const cats = [
      { id: 'cha-an', parentId: null, visible: false },
      { id: 'con', parentId: 'cha-an', visible: true },
      { id: 'an', parentId: null, visible: false },
      { id: 'hien', parentId: null, visible: true },
    ];
    expect(['con', 'an', 'hien', null].map((id) => hiddenByCategory(id, cats))).toEqual([true, true, false, false]);
  });
});
