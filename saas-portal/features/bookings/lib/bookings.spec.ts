import { BookingSettingsInput } from '@saas/schema';
import { DEFAULT_BOOKING_SETTINGS, shopBookingErrors, bookingActions, checkReschedule, checkShopBooking, refFor, rescheduledNotice, shopDateRange, timing, vnParts, dayGroup } from './bookings';
import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';

const t = translator('vi', 'bookings');
const f = createFormat('vi');

const now = Date.parse('2027-03-01T03:00:00Z');
const at = (minutes: number, status: 'new' | 'confirmed' | 'done' = 'confirmed') => ({ status, startsAt: new Date(now + minutes * 60_000).toISOString() });

describe('lịch hẹn ở Portal', () => {
  it('chưa đến giờ thì không có nút hoàn thành hay khách không đến', () => {
    expect(bookingActions(at(60), t, now).map((a) => a.next)).toEqual(['cancelled']);
    expect(bookingActions(at(-5), t, now).map((a) => a.next)).toEqual(['done', 'no_show', 'cancelled']);
    expect(bookingActions(at(60, 'new'), t, now).map((a) => a.next)).toEqual(['confirmed', 'cancelled']);
    expect(bookingActions(at(-5, 'done'), t, now)).toEqual([]);
  });

  it('nhắc sắp đến giờ trong 2 giờ, và lịch đã qua giờ còn mở', () => {
    expect(timing(at(119), now)).toBe('soon');
    expect(timing(at(180), now)).toBeNull();
    expect(timing(at(-1, 'new'), now)).toBe('past');
    expect(timing(at(-1, 'done'), now)).toBeNull();
  });

  const fields = { serviceId: '01a23808-1795-77cc-8f7e-cd6c494b3d1a', date: '2027-03-02', time: '10:15', staffId: '', name: 'Chị Hoa', phone: ' ', note: '' };
  const ref = '3f0e8f0a-1111-4222-8333-944455556666';

  it('shop thêm lịch: bỏ trống số điện thoại, nhân viên, ghi chú thì không gửi', () => {
    expect(checkShopBooking(fields, ref)).toEqual({ body: { clientRef: ref, serviceId: fields.serviceId, date: '2027-03-02', time: '10:15', customer: { name: 'Chị Hoa' } } });
    expect(checkShopBooking({ ...fields, phone: '12345' }, ref)).toEqual({ error: 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0' });
    expect(checkShopBooking({ ...fields, name: ' ' }, ref)).toEqual({ error: 'Nhập họ tên' });
  });

  it('gửi lại cùng nội dung giữ mã cũ, sửa nội dung thì mã mới', () => {
    let n = 0;
    const make = () => `ref-${++n}`;
    const first = refFor(undefined, fields, make);
    expect(refFor(first, { ...fields }, make).clientRef).toBe('ref-1');
    expect(refFor(first, { ...fields, time: '11:00' }, make).clientRef).toBe('ref-2');
  });

  it('khoảng ngày nhận theo lịch Việt Nam', () => {
    expect(shopDateRange(new Date('2027-03-01T18:00:00Z'))).toEqual({ min: '2027-03-01', max: '2028-03-01' });
  });

  it('đổi giờ: điền sẵn giờ Việt Nam, bỏ trống nhân viên thì không gửi', () => {
    expect(vnParts('2027-03-01T18:30:00.000Z')).toEqual({ date: '2027-03-02', time: '01:30' });
    const startsAt = '2027-03-01T03:00:00.000Z';
    const previous = { startsAt };
    const staffId = '01a23808-1795-77cc-8f7e-cd6c494b3d1a';
    expect(checkReschedule({ date: '2027-03-02', time: '14:00', staffId: '' }, previous, t)).toEqual({ body: { date: '2027-03-02', time: '14:00', previousStartsAt: startsAt, previousStaffId: null } });
    expect(checkReschedule({ date: '2027-03-02', time: '14:00', staffId: '' }, { startsAt, staffId }, t)).toEqual({ body: { date: '2027-03-02', time: '14:00', previousStartsAt: startsAt, previousStaffId: staffId } });
    expect(checkReschedule({ date: '', time: '14:00', staffId: '' }, previous, t)).toEqual({ error: 'Chọn đủ ngày và giờ mới' });
  });

  it('đổi giờ: nhắc shop báo khách, vì khách không được thông báo', () => {
    const b = { code: 'LH-ABCDEF', startsAt: '2027-03-02T07:00:00.000Z' };
    expect(rescheduledNotice({ ...b, source: 'online' }, t, f)).toContain('không được thông báo');
    expect(rescheduledNotice({ ...b, source: 'shop' }, t, f)).toContain('Nhớ báo cho khách');
  });

  it('cài đặt mặc định hợp lệ', () => {
    expect(BookingSettingsInput.safeParse(DEFAULT_BOOKING_SETTINGS).success).toBe(true);
  });
});


describe('lỗi từng trường khi shop thêm lịch', () => {
  const valid = { serviceId: '01a23808-1795-77cc-8f7e-cd6c494b3d1a', date: '2026-12-11', time: '09:30', name: 'Khách demo', phone: '', staffId: '', note: '' };
  it('cho phép bỏ trống các trường tùy chọn', () => expect(shopBookingErrors(valid, t, f)).toEqual({}));
  it('trả lỗi đúng ô thay vì dừng ở lỗi đầu', () => {
    expect(shopBookingErrors({ ...valid, serviceId: '', time: '', name: ' ', phone: '123' }, t, f)).toMatchObject({ serviceId: expect.any(String), time: expect.any(String), name: expect.any(String), phone: expect.any(String) });
  });
  it('chặn ngày ngoài khoảng máy chủ nhận', () => {
    const range = { min: '2026-12-12', max: '2027-12-11' };
    const message = (locale: 'vi' | 'en' | 'zh-CN') => shopBookingErrors({ ...valid, date: '2026-01-01' }, translator(locale, 'bookings'), createFormat(locale), range).date;
    expect(message('vi')).toContain('12/12/2026');
    expect(message('en')).toContain('11/12/2027');
    expect(message('zh-CN')).toContain('2026/12/12');
  });
  it('ghi chú quá dài có lỗi riêng', () => {
    expect(shopBookingErrors({ ...valid, note: 'a'.repeat(501) }, t, f)).toHaveProperty('note');
  });
});

describe('nhóm lịch theo ngày', () => {
  const now = Date.parse('2026-12-22T03:00:00Z'); // 10:00 thứ Ba 22/12 giờ Việt Nam

  it('Hôm qua, Hôm nay, Ngày mai theo ngày Việt Nam, kể cả gần nửa đêm', () => {
    expect(dayGroup('2026-12-22T16:30:00Z', t, f, now)).toMatchObject({ key: '2026-12-22', label: 'Hôm nay' });
    expect(dayGroup('2026-12-22T17:30:00Z', t, f, now)).toMatchObject({ key: '2026-12-23', label: 'Ngày mai' });
    expect(dayGroup('2026-12-21T05:00:00Z', t, f, now).label).toBe('Hôm qua');
    expect(dayGroup('2026-12-22T16:30:00Z', t, f, now).sub).toBe('Thứ Ba, 22/12');
    expect(f.clock('2026-12-22T17:30:00Z')).toBe('00:30');
  });

  it('ngày xa hơn ghi thứ và ngày, khác năm thì có năm', () => {
    const far = dayGroup('2026-12-25T02:00:00Z', t, f, now);
    expect(far.label).toBe('Thứ Sáu');
    expect(far.sub).toContain('25');
    expect(dayGroup('2027-01-05T02:00:00Z', t, f, now).sub).toContain('2027');
  });
});
