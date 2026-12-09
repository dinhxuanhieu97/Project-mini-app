import { INITIAL_NAV, back, current, go, openLink, tab } from './navigation';

const ID = '0190a5f2-0000-7000-8000-000000000001';

describe('điều hướng runtime', () => {
  it('mở danh mục, sản phẩm rồi quay lại đúng thứ tự, không lùi quá Trang chủ', () => {
    let nav = go(INITIAL_NAV, openLink({ kind: 'category', id: ID })!);
    nav = go(nav, openLink({ kind: 'product', id: ID })!);
    expect(current(nav)).toEqual({ page: 'product', id: ID });
    nav = back(nav);
    expect(current(nav)).toEqual({ page: 'products', categoryId: ID });
    expect(current(back(back(back(nav))))).toEqual({ page: 'home' });
  });

  it('bấm tab thì bỏ lịch sử cũ', () => {
    expect(tab('home').stack).toHaveLength(1);
    expect(current(back(tab('cart')))).toEqual({ page: 'home' });
  });

  it('bài viết và dịch vụ mở trang chi tiết; liên kết Zalo OA trả null', () => {
    expect(openLink({ kind: 'post', id: ID })).toEqual({ page: 'post', id: ID });
    expect(openLink({ kind: 'service', id: ID })).toEqual({ page: 'service', id: ID });
    expect(openLink({ kind: 'chat_oa' })).toBeNull();
  });

  it('ngăn xếp không phình vô hạn', () => {
    let nav = INITIAL_NAV;
    for (let i = 0; i < 100; i++) nav = go(nav, { page: 'product', id: ID });
    expect(nav.stack.length).toBeLessThanOrEqual(20);
  });
});
