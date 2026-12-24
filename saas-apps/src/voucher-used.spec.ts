import { markUsedUp, readUses, rememberUse } from './voucher-used';

const offer = { code: 'LAN20', name: '', type: 'percent' as const, value: 20, minSubtotal: 0, endsAt: '2027-01-23T16:59:00.000Z', usable: true, saving: 20000, perCustomerLimit: 2 };

describe('mã đã dùng hết lượt nhớ trên máy', () => {
  beforeEach(() => {
    const saved = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) } });
  });

  it('đủ số lượt mỗi khách thì chuyển sang chưa dùng được, riêng từng cửa hàng', () => {
    rememberUse('shop', 'LAN20', 'used');
    expect(markUsedUp([offer], readUses('shop'))[0]!.usable).toBe(true);
    rememberUse('shop', 'LAN20', 'used');
    expect(markUsedUp([offer], readUses('shop'))[0]).toMatchObject({ usable: false, reason: 'Bạn đã dùng mã này' });
    expect(markUsedUp([offer], readUses('shop-khac'))[0]!.usable).toBe(true);
  });

  it('máy chủ báo hết lượt thì nhớ ngay; mã đang áp vào đơn giữ nguyên', () => {
    rememberUse('shop', 'LAN20', 'full');
    rememberUse('shop', 'LAN20', 'used');
    expect(markUsedUp([offer], readUses('shop'))[0]!.usable).toBe(false);
    expect(markUsedUp([offer], readUses('shop'), 'LAN20')[0]!.usable).toBe(true);
  });
});
