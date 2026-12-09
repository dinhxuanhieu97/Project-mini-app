import { formatCredit, grantText, groupAddons, validityText, type Addon } from './addons';

const A = (key: string, entitlementKey: string, quota: number): Addon => ({ key, name: key, entitlementKey, quota, months: 12, priceCredit: 149000 });

describe('kho tiện ích', () => {
  it('định dạng giá, phần cộng thêm, hiệu lực', () => {
    expect(formatCredit(1499000)).toBe(`${(1499000).toLocaleString('vi-VN')} Credit`);
    expect(grantText(A('s', 'storage_bytes', 5 * 1024 ** 3))).toBe('5 GB');
    expect(grantText(A('b', 'items.branch', 5))).toBe('5 chi nhánh');
    expect(validityText({ months: 12 })).toBe('Hiệu lực 12 tháng');
  });
  it('gom nhóm, bỏ nhóm rỗng', () => {
    const g = groupAddons([A('s', 'storage_bytes', 1), A('b', 'items.branch', 1)]);
    expect(g.map((x) => x.title)).toEqual(['Dung lượng ảnh', 'Chi nhánh']);
    expect(groupAddons([A('b', 'items.branch', 1)]).map((x) => x.title)).toEqual(['Chi nhánh']);
  });
});
