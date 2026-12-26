import { badgeText, idsOpenedBy, menuCount, unreadByHref, buildNotices, markRead, parseRead, readKey, groupNotices, type NoticeHistoryItem } from './notifications';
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

  it('badgeText gộp từ 100 trở lên', () => {
    expect(badgeText(4)).toBe('4');
    expect(badgeText(12)).toBe('12');
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
  });
});

it('chuông dẫn đến phản ánh và hiển thị đúng trạng thái', () => {
  const item = { kind: 'feedback', id: 'feedback:3', entityId: '3', code: 'PA-234567', status: 'answered', at: '2026-12-11T01:00:00.000Z' } as const;
  expect(buildNotices([item], text)).toEqual([expect.objectContaining({
    title: 'Phản ánh PA-234567', detail: 'Đã trả lời', href: '/feedback',
  })]);
});

const feedback = { id: 'feedback:3', entityId: '3', kind: 'feedback', code: 'PA-G7B2NS', status: 'answered', at: '2026-12-11T00:00:00.000Z' } as const;

describe('đồng bộ chuông và menu', () => {
  const items = buildNotices([order, { ...order, id: 'order:9', code: 'DH09' }, booking, feedback], text);

  it('đếm chưa đọc theo trang đích', () => {
    expect(unreadByHref(groupNotices(items, []).fresh)).toEqual({ '/orders': 2, '/bookings': 1, '/feedback': 1 });
    expect(unreadByHref(groupNotices(items, ['order:1', 'feedback:3']).fresh)).toEqual({ '/orders': 1, '/bookings': 1 });
  });

  it('mở Phản ánh thì chỉ phản ánh thành đã đọc, chuông và menu giảm cùng lúc', () => {
    const { fresh } = groupNotices(items, []);
    const ids = idsOpenedBy('/feedback', fresh);
    expect(ids).toEqual(['feedback:3']);
    const after = groupNotices(items, markRead(items, [], ids)).fresh;
    expect(after).toHaveLength(fresh.length - 1);
    expect(unreadByHref(after)['/feedback']).toBeUndefined();
    expect(unreadByHref(after)['/orders']).toBe(2);
  });

  it('trang con cũng tính, nhưng không nhầm tiền tố giống nhau', () => {
    const { fresh } = groupNotices(items, []);
    expect(idsOpenedBy('/orders/DH01', fresh)).toEqual(['order:1', 'order:9']);
    expect(idsOpenedBy('/orders-archive', fresh)).toEqual([]);
    expect(idsOpenedBy('/', fresh)).toEqual([]);
  });

  it('menu lấy số lớn hơn giữa việc chờ xử lý và chưa đọc', () => {
    expect(menuCount(0, 2)).toEqual({ count: 2, kind: 'unread' });
    expect(menuCount(3, 1)).toEqual({ count: 3, kind: 'waiting' });
    expect(menuCount(0, 0)).toEqual({ count: 0, kind: 'waiting' });
  });
});
