import { listSearch, pageCells, pageRange, readList } from './pagination';

describe('pageCells', () => {
  it('tối đa 7 trang thì hiện hết', () => {
    expect(pageCells(1, 1)).toEqual([1]);
    expect(pageCells(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('nhiều hơn thì luôn đủ 7 ô để thanh không xê dịch', () => {
    expect(pageCells(1, 129)).toEqual([1, 2, 3, 4, 5, '…', 129]);
    expect(pageCells(4, 129)).toEqual([1, 2, 3, 4, 5, '…', 129]);
    expect(pageCells(12, 129)).toEqual([1, '…', 11, 12, 13, '…', 129]);
    expect(pageCells(126, 129)).toEqual([1, '…', 125, 126, 127, 128, 129]);
    for (let p = 1; p <= 8; p++) expect(pageCells(p, 8)).toHaveLength(7);
  });
});

it('pageRange: dòng đầu, dòng cuối, số trang', () => {
  expect(pageRange(2, 20, 66)).toEqual({ first: 21, last: 40, pages: 4 });
  expect(pageRange(4, 20, 66)).toEqual({ first: 61, last: 66, pages: 4 });
  expect(pageRange(1, 20, 0)).toEqual({ first: 0, last: 0, pages: 1 });
});

describe('danh sách trên địa chỉ trang', () => {
  const filters = ['', 'new', 'done'] as const;
  it('ghi rồi đọc lại ra như cũ; mặc định thì địa chỉ gọn', () => {
    const state = { filter: 'new', q: 'bình & an', page: 3, size: 50 } as const;
    expect(readList(listSearch(state, filters), filters)).toEqual(state);
    expect(listSearch({ filter: '', q: '', page: 1, size: 20 }, filters)).toBe('');
  });
  it('giá trị sai thì về mặc định', () => {
    for (const bad of ['?loc=xyz&trang=-2&dong=7', '?trang=abc', '?trang=1.5', '?muc=cai-dat'])
      expect(readList(bad, filters)).toEqual({ filter: '', q: '', page: 1, size: 20 });
  });
});
