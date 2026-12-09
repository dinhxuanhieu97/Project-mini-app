import { BookingSettingsInput } from '@saas/schema';
import { DEFAULT_BOOKING_SETTINGS, bookingActions, checkReschedule, checkShopBooking, refFor, rescheduledNotice, shopDateRange, timing, vnParts } from './bookings';

const now = Date.parse('2027-03-01T03:00:00Z');
const at = (minutes: number, status: 'new' | 'confirmed' | 'done' = 'confirmed') => ({ status, startsAt: new Date(now + minutes * 60_000).toISOString() });

describe('lịch hẹn ở Portal', () => {
  it('chưa đến giờ thì không có nút hoàn thành hay khách không đến', () => {
    expect(bookingActions(at(60), now).map((a) => a.next)).toEqual(['cancelled']);
    expect(bookingActions(at(-5), now).map((a) => a.next)).toEqual(['done', 'no_show', 'cancelled']);
    expect(bookingActions(at(60, 'new'), now).map((a) => a.next)).toEqual(['confirmed', 'cancelled']);
    expect(bookingActions(at(-5, 'done'), now)).toEqual([]);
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
    const previous = '2027-03-01T03:00:00.000Z';
    expect(checkReschedule({ date: '2027-03-02', time: '14:00', staffId: '' }, previous)).toEqual({ body: { date: '2027-03-02', time: '14:00', previousStartsAt: previous } });
    expect(checkReschedule({ date: '', time: '14:00', staffId: '' }, previous)).toEqual({ error: 'Chọn đủ ngày và giờ mới' });
  });

  it('đổi giờ: nhắc shop báo khách, vì khách không được thông báo', () => {
    const b = { code: 'LH-ABCDEF', startsAt: '2027-03-02T07:00:00.000Z' };
    expect(rescheduledNotice({ ...b, source: 'online' })).toContain('không được thông báo');
    expect(rescheduledNotice({ ...b, source: 'shop' })).toContain('Nhớ báo cho khách');
  });

  it('cài đặt mặc định hợp lệ', () => {
    expect(BookingSettingsInput.safeParse(DEFAULT_BOOKING_SETTINGS).success).toBe(true);
  });
});
