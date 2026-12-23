import { addonName, attention, describe as describeRow, expiringSoon, expiryText, extraNote, formatBytes, grantSource, level, limitName, percent, planName, planNotice, type PlanInfo, type UsageRow } from './usage';
import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';

const t = translator('vi', 'alerts');
const e = translator('vi', 'entitlements');
const f = createFormat('vi');

const row = (p: Partial<UsageRow> = {}): UsageRow => ({ key: 'items.product', label: 'Sản phẩm', unit: 'count', quota: 500, used: 0, extra: 0, extraExpiresAt: null, ...p });

describe('hiển thị hạn mức', () => {
  it('định dạng dung lượng', () => {
    expect(formatBytes(0, f)).toBe('0 B');
    expect(formatBytes(1023, f)).toBe('1023 B');
    expect(formatBytes(1024, f)).toBe('1 KB');
    expect(formatBytes(1106024, f)).toBe('1,1 MB');
    expect(formatBytes(200 * 1024 * 1024, f)).toBe('200 MB');
    expect(formatBytes(1024 ** 3, f)).toBe('1 GB');
  });
  it('mức độ: còn nhiều, sắp đầy từ 80%, đã đầy khi chạm hoặc vượt', () => {
    expect(level(row({ used: 399 }))).toBe('ok');
    expect(level(row({ used: 400 }))).toBe('near');
    expect(level(row({ used: 500 }))).toBe('full');
    expect(level(row({ used: 600 }))).toBe('full');
    expect(level(row({ quota: 0, used: 0 }))).toBe('full');
  });
  it('phần trăm nằm trong 0..100', () => {
    expect(percent(row({ used: 125 }))).toBe(25);
    expect(percent(row({ used: 900 }))).toBe(100);
    expect(percent(row({ quota: 0 }))).toBe(100);
  });
  it('mô tả dùng đúng đơn vị', () => {
    expect(describeRow(row({ used: 6 }), f)).toBe('6 / 500');
    expect(describeRow(row({ unit: 'bytes', used: 1048576, quota: 209715200 }), f)).toBe('1 MB / 200 MB');
  });
  it('ghi chú phần cấp thêm, có hạn hoặc không hạn', () => {
    expect(extraNote(row(), e, f)).toBeNull();
    expect(extraNote(row({ extra: 100 }), e, f)).toBe('Gồm +100 cấp thêm, không hết hạn.');
    expect(extraNote(row({ unit: 'bytes', extra: 5 * 1024 ** 3, extraExpiresAt: '2027-12-03T00:00:00.000Z' }), e, f)).toMatch(/^Gồm \+5 GB cấp thêm, đến .*2027/);
  });
  it('mục cần chú ý: chỉ đầy hoặc sắp đầy, đầy trước rồi theo phần trăm', () => {
    const rows = [row({ key: 'a', used: 10 }), row({ key: 'b', used: 420 }), row({ key: 'c', used: 500 }), row({ key: 'd', used: 450 })];
    expect(attention(rows).map((r) => r.key)).toEqual(['c', 'd', 'b']);
  });
});

describe('hạn gói và nhắc gia hạn', () => {
  const now = new Date('2026-12-06T00:00:00Z');
  const plan = (expiresAt: string | null, locked = false): PlanInfo => ({ key: 'pro', name: 'Pro', expiresAt, locked });
  it('không hết hạn hoặc còn xa thì không nhắc', () => {
    expect(planNotice(plan(null), now, t, e, f)).toBeNull();
    expect(planNotice(plan('2027-06-01T00:00:00Z'), now, t, e, f)).toBeNull();
  });
  it('trong 30 ngày thì nhắc kèm số ngày còn lại', () => {
    const n = planNotice(plan('2026-12-16T00:00:00Z'), now, t, e, f)!;
    expect(n.tone).toBe('warn');
    expect(n.text).toContain('còn 10 ngày');
  });
  it('hết hạn thì báo khóa, nói rõ app khách vẫn chạy', () => {
    const n = planNotice(plan('2026-12-01T00:00:00Z', true), now, t, e, f)!;
    expect(n.tone).toBe('error');
    expect(n.text).toContain('vẫn hoạt động');
  });
  it('nguồn, hạn của tiện ích', () => {
    expect(grantSource('addon:branch-1', e)).toBe('Kho tiện ích');
    expect(grantSource('manual', e)).toBe('Nền tảng cấp');
    expect(expiryText(null, e, f)).toBe('Không hết hạn');
    expect(expiringSoon({ expiresAt: '2026-12-20T00:00:00Z' }, now)).toBe(true);
    expect(expiringSoon({ expiresAt: '2027-12-20T00:00:00Z' }, now)).toBe(false);
    expect(expiringSoon({ expiresAt: null }, now)).toBe(false);
  });

  it('tên theo mã; mã chưa có bản dịch thì dùng tên máy chủ trả', () => {
    const en = translator('en', 'entitlements');
    expect([planName({ key: 'free', name: 'Miễn phí' }, en), planName({ key: 'moi', name: 'Gói mới' }, en)]).toEqual(['Free', 'Gói mới']);
    expect(addonName({ key: 'storage-5gb', name: '+5 GB dung lượng' }, en)).toBe('+5 GB storage');
    expect(limitName({ key: 'items.product', label: 'Sản phẩm' }, en)).toBe('Products');
    expect(formatBytes(1106024, createFormat('en'))).toBe('1.1 MB');
  });
});
