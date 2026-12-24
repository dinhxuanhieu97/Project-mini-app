import { CONTENT_DATA, CONTENT_KINDS } from '@saas/schema';
import { FIELDS, categoryOptions, contentLinkOptions, linkToValue, toData, toForm, valueToLink } from './forms';

describe('form nội dung', () => {
  it('đủ form cho mọi loại', () => {
    expect(Object.keys(FIELDS).sort()).toEqual([...CONTENT_KINDS].sort());
  });

  it('chuyển form thành dữ liệu hợp lệ theo schema API', () => {
    const cases = {
      banner: { subtitle: '', link: 'page:services' },
      service: { price: '320.000', originalPrice: '400,000', sessions: '5', durationMin: '' },
      promotion: { highlight: '25%', ctaLabel: 'Đặt ngay', link: 'follow_oa' },
      post: { publishedAt: '2026-11-28', tag: ' Sự kiện ' },
      category: {},
      branch: { address: '12 Lê Lợi', phone: '0901234567', hours: '' },
      product: { price: '99.000', featured: 'true', unit: 'Chai' },
    } as const;
    for (const kind of CONTENT_KINDS) {
      const r = CONTENT_DATA[kind].safeParse(toData(kind, cases[kind]));
      expect(r.success).toBe(true);
    }
    expect(toData('service', cases.service)).toEqual({ price: 320000, originalPrice: 400000, sessions: 5 });
  });

  it('chữ gõ vào ô số không bị lặng lẽ đổi thành số', () => {
    expect(toData('service', { price: '3oo000' }).price).toBe('3oo000');
    expect(toData('service', { price: '-5' }).price).toBe('-5');
  });

  it('đọc lại rồi lưu không làm mất liên kết', () => {
    const data = { highlight: 'x', ctaLabel: 'y', link: { kind: 'product', id: '0190a5f2-0000-7000-8000-000000000001' } };
    expect(toData('promotion', toForm('promotion', data))).toEqual(data);
  });
});

describe('cây danh mục', () => {
  it('xếp con ngay sau cha và ghi kèm tên cha', () => {
    const list = [
      { id: 'b', title: 'Con', parentId: 'a' },
      { id: 'c', title: 'Khác', parentId: null },
      { id: 'a', title: 'Cha', parentId: null },
    ];
    expect(categoryOptions(list).map((x) => x.label)).toEqual(['Khác', 'Cha', 'Cha › Con']);
  });

  it('cờ nổi bật giữ nguyên qua một vòng đọc rồi lưu', () => {
    expect(toData('product', toForm('product', { price: 1, featured: false, gallery: [] }))).toEqual({ price: 1, featured: false });
  });
});

it('ô liên kết chọn được danh mục, sản phẩm và bài viết; chọn bài ra đúng liên kết (S441)', () => {
  const t = (key: string, values?: Record<string, unknown>) => `${key}|${values?.name ?? ''}`;
  const options = contentLinkOptions(
    { categories: [{ id: 'c1', title: 'Áo', parentId: null }], products: [{ id: 'p1', title: 'Áo thun' }], posts: [{ id: 'b1', title: 'Thực đơn tuần' }] },
    t as Parameters<typeof contentLinkOptions>[1],
  );
  expect(options).toEqual([
    { value: 'category:c1', label: 'link.category|Áo' },
    { value: 'product:p1', label: 'link.product|Áo thun' },
    { value: 'post:b1', label: 'link.post|Thực đơn tuần' },
  ]);
  expect(valueToLink('post:b1')).toEqual({ kind: 'post', id: 'b1' });
  expect(linkToValue({ kind: 'post', id: 'b1' })).toBe('post:b1');
});
