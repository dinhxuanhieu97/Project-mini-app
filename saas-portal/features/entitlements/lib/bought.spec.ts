import { boughtPlan } from './bought';
import type { PlansView } from './plans';

const now = new Date('2026-12-29T03:00:00.000Z');
const view = {
  plans: [{ key: 'free', name: 'Miễn phí', limits: {} }, { key: 'ban-hang', name: 'Bán hàng', limits: {} }],
  options: [{ key: 'plan-ban-hang-12', planKey: 'ban-hang', months: 12 }],
} as unknown as PlansView;
const at = (grantedUntil: string, key = 'plan-ban-hang-12') => boughtPlan({ key, name: '', grantedUntil }, view, now);

describe('hộp chúc mừng sau khi mua', () => {
  it('mua mới, kể cả đơn vừa xong ít phút trước', () => {
    expect(at('2027-12-29T02:55:00.000Z')).toMatchObject({ renewed: false, plan: { key: 'ban-hang' } });
  });
  it('gia hạn: hạn mới xa hơn số tháng vừa mua', () => {
    expect(at('2028-12-29T03:00:00.000Z')?.renewed).toBe(true);
    expect(at('2028-01-05T03:00:00.000Z')?.renewed).toBe(true);
  });
  it('tiện ích, hoặc chưa tải được gói: không phải gói', () => {
    expect(at('2027-12-29T03:00:00.000Z', 'storage-5gb')).toBeNull();
    expect(boughtPlan({ key: 'plan-ban-hang-12', name: '', grantedUntil: '2027-12-29T03:00:00.000Z' }, undefined, now)).toBeNull();
  });
});
