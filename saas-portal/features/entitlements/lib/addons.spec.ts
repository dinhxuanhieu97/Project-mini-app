import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';
import { grantText, groupAddons, type Addon } from './addons';

const t = translator('vi', 'entitlements');
const f = createFormat('vi');

const A = (key: string, entitlementKey: string, quota: number): Addon => ({ key, name: key, entitlementKey, quota, months: 12, priceCredit: 149000 });

describe('kho tiện ích', () => {
  it('phần cộng thêm và hiệu lực', () => {
    expect(grantText(A('s', 'storage_bytes', 5 * 1024 ** 3), t, f)).toBe('Thêm 5 GB · Hiệu lực 12 tháng');
    expect(grantText(A('b', 'items.branch', 5), t, f)).toBe('Thêm 5 chi nhánh · Hiệu lực 12 tháng');
    expect(grantText(A('b', 'items.branch', 1), translator('en', 'entitlements'), createFormat('en'))).toBe('Adds 1 branch · Valid for 12 months');
  });
  it('gom nhóm, bỏ nhóm rỗng', () => {
    const g = groupAddons([A('s', 'storage_bytes', 1), A('b', 'items.branch', 1)], t);
    expect(g.map((x) => x.title)).toEqual(['Dung lượng ảnh', 'Chi nhánh']);
    expect(groupAddons([A('b', 'items.branch', 1)], t).map((x) => x.title)).toEqual(['Chi nhánh']);
  });
});
