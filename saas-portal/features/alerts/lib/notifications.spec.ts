import { badgeText, buildNotices, markRead, parseRead, readKey, groupNotices, type NoticeHistoryItem } from './notifications';
import { translator } from '../../../lib/i18n/messages';

const text = { alerts: translator('vi', 'alerts'), orders: translator('vi', 'orders'), bookings: translator('vi', 'bookings') };

const order = { id: 'order:1', entityId: '1', kind: 'order', code: 'DH01', status: 'new', at: '2026-12-11T02:00:00.000Z' } as const;
const booking = { id: 'booking:2', entityId: '2', kind: 'booking', code: 'LH02', status: 'confirmed', at: '2026-12-11T01:00:00.000Z' } as const;

describe('buildNotices', () => {
  it('rỗng khi chưa có lịch sử và cảnh báo', () => {
    expect(buildNotices([], text)).toEqual([]);
  });

  it('giữ thứ tự, ID và trạng thái từ API', () => {
    const items = buildNotices([order, booking], text);
    expect(items.map((item) => item.id)).toEqual(['order:1', 'booking:2']);
    expect(items[0]).toMatchObject({ title: 'Đơn hàng DH01', detail: 'Chờ xác nhận', href: '/orders', at: order.at });
    expect(items[1]).toMatchObject({ title: 'Lịch hẹn LH02', detail: 'Đã xác nhận', href: '/bookings' });
  });

  it('giữ nhắc gói và hóa đơn từ dữ liệu Shell', () => {
    const items = buildNotices([order], text, { tone: 'error', text: 'Gói đã hết hạn.' }, { pending: 2, overdue: 1 });
    expect(items[0]).toMatchObject({ title: 'Gói đã hết hạn', tone: 'error', href: '/usage' });
    expect(items[1]).toMatchObject({ title: 'Hóa đơn chờ xuất', tone: 'warn', detail: '2 hóa đơn chờ ghi số, 1 quá 1 ngày.' });
    expect(items[2]).toMatchObject({ id: order.id });
  });
});

describe('trạng thái đã đọc', () => {
  it('giữ đã đọc khi đơn đổi trạng thái; mục mới vẫn chưa đọc', () => {
    const items = buildNotices([order, booking], text);
    const read = markRead(items, [], [order.id]);
    const groups = groupNotices(buildNotices([{ ...order, status: 'done' }, booking], text), read);
    expect(groups.fresh.map((item) => item.id)).toEqual([booking.id]);
    expect(groups.seen.map((item) => item.id)).toEqual([order.id]);
  });

  it('lưu đủ 50 mục lịch sử cùng nhắc gói và hóa đơn', () => {
    const history: NoticeHistoryItem[] = Array.from({ length: 50 }, (_, i) => ({ ...order, id: `order:${i}` }));
    const items = buildNotices(history, text, { tone: 'warn', text: 'Sắp hết hạn.' }, { pending: 1, overdue: 0 });
    const read = markRead(items, Array.from({ length: 60 }, (_, i) => `old:${i}`), items.map((item) => item.id));
    expect(read).toHaveLength(52);
    expect(groupNotices(items, read).fresh).toEqual([]);
  });

  it('ưu tiên giữ các tin đã đọc đang hiển thị khi bộ nhớ đầy', () => {
    const items = buildNotices([order, booking], text);
    const stored = [order.id, ...Array.from({ length: 51 }, (_, i) => `old:${i}`)];
    const read = markRead(items, stored, [booking.id]);
    expect(read).toHaveLength(52);
    expect(groupNotices(items, read).fresh).toEqual([]);
  });

  it('tách trạng thái giữa tài khoản và cửa hàng', () => {
    expect(new Set([readKey('user-1', 'shop-1'), readKey('user-2', 'shop-1'), readKey('user-1', 'shop-2')]).size).toBe(3);
  });

  it('parseRead chịu được dữ liệu hỏng', () => {
    expect(parseRead(null)).toEqual([]);
    expect(parseRead('không phải json')).toEqual([]);
    expect(parseRead('{"a":1}')).toEqual([]);
    expect(parseRead('["a",1,"b"]')).toEqual(['a', 'b']);
  });

  it('badgeText gộp từ 10 trở lên', () => {
    expect(badgeText(4)).toBe('4');
    expect(badgeText(12)).toBe('9+');
  });
});

it('chuông dẫn đến phản ánh và hiển thị đúng trạng thái', () => {
  const item = { kind: 'feedback', id: 'feedback:3', entityId: '3', code: 'PA-234567', status: 'answered', at: '2026-12-11T01:00:00.000Z' } as const;
  expect(buildNotices([item], text)).toEqual([expect.objectContaining({
    title: 'Phản ánh PA-234567', detail: 'Đã trả lời', href: '/feedback',
  })]);
});
