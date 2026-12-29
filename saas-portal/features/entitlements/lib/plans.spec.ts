import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';
import { compareRows, isExtension, planSavings, planStatus, showPlans, type PlanOption, type PlansView } from './plans';
import { RENEW_NOTICE_DAYS } from './usage';

const f = createFormat('vi');
const GB = 1024 ** 3;
const limits = (product: number, branch: number, storage: number) => ({ 'items.product': product, 'items.branch': branch, storage_bytes: storage, 'items.post': 200 });
const view = (over: Partial<PlansView> = {}): PlansView => ({
  onSale: true,
  current: { key: 'free', name: 'Miễn phí', expiresAt: null, locked: false },
  plans: [
    { key: 'free', name: 'Miễn phí', limits: limits(100, 1, 200 * 1024 ** 2) },
    { key: 'ban-hang', name: 'Bán hàng', limits: limits(2000, 3, 5 * GB) },
  ],
  options: [],
  overFree: [],
  ...over,
});
const paid = (locked: boolean) => ({ key: 'ban-hang', name: 'Bán hàng', expiresAt: '2027-12-29T00:00:00.000Z', locked });

describe('gói của cửa hàng', () => {
  it('chưa mở bán: cửa hàng Miễn phí không thấy gì, cửa hàng có gói vẫn thấy hạn', () => {
    expect(showPlans(view({ onSale: false }))).toBe(false);
    expect(showPlans(view({ onSale: false, current: paid(false) }))).toBe(true);
    expect(showPlans(view())).toBe(true);
  });

  it('chỉ so các mức khác nhau', () => {
    const rows = compareRows(view(), translator('vi', 'entitlements'), f);
    expect(rows.map((r) => [r.label, ...r.values])).toEqual([
      ['Sản phẩm', '100', '2.000'],
      ['Chi nhánh', '1', '3'],
      ['Dung lượng ảnh', '200 MB', '5 GB'],
    ]);
    expect(compareRows(view({ plans: view().plans.slice(0, 1) }), translator('vi', 'entitlements'), f)).toEqual([]);
  });

  it('còn hạn là gia hạn; hết hạn hay đang Miễn phí là mua', () => {
    const o = { planKey: 'ban-hang' };
    expect(isExtension(view({ current: paid(false) }), o)).toBe(true);
    expect(isExtension(view({ current: paid(true) }), o)).toBe(false);
    expect(isExtension(view(), o)).toBe(false);
  });

  it('nhắc từ đúng mốc gia hạn, không nhắc gói không có hạn', () => {
    const plan = paid(false);
    const expiry = Date.parse(plan.expiresAt);
    const firstNotice = expiry - RENEW_NOTICE_DAYS * 86_400_000;
    expect(planStatus(view().current, new Date(expiry))).toBe('active');
    expect(planStatus(plan, new Date(firstNotice - 1))).toBe('active');
    expect(planStatus(plan, new Date(firstNotice))).toBe('soon');
    expect(planStatus(plan, new Date(expiry - 1))).toBe('soon');
    expect(planStatus(plan, new Date(expiry))).toBe('expired');
    expect(planStatus(paid(true), new Date(firstNotice))).toBe('expired');
  });

  const option = (months: number, priceCredit: number): PlanOption => ({
    key: `plan-ban-hang-${months}`, name: 'Bán hàng', planKey: 'ban-hang', months, priceCredit, newExpiresAt: null,
  });
  it('chỉ thẻ 24 tháng ghi chênh lệch, theo giá đang bán và không phụ thuộc thứ tự', () => {
    const year = option(12, 2500);
    const twoYears = option(24, 4123);
    expect(planSavings([twoYears, year], twoYears)).toBe(877);
    expect(planSavings([year, twoYears], year)).toBeNull();
  });

  it('không báo tiết kiệm khi thiếu thời hạn cùng gói hoặc giá không rẻ hơn', () => {
    const year = option(12, 2500);
    const twoYears = option(24, 4500);
    expect(planSavings([year], year)).toBeNull();
    expect(planSavings([twoYears], twoYears)).toBeNull();
    expect(planSavings([{ ...year, planKey: 'other' }, twoYears], twoYears)).toBeNull();
    for (const price of [5000, 5200]) {
      const fullPrice = option(24, price);
      expect(planSavings([year, fullPrice], fullPrice)).toBeNull();
    }
  });
});
