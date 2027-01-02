import { bookingTime, checkBooking, dayLabel, loadBookingOptions, loadSlots, submitBooking } from './booking';

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('đặt lịch', () => {
  it('báo lỗi tiếng Việt khi thiếu tên hoặc sai số', () => {
    expect(checkBooking({ name: '', phone: '123', note: '' })).toEqual({ name: 'Nhập họ tên', phone: 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0' });
    expect(checkBooking({ name: 'An', phone: '0912 345 678', note: '' })).toEqual({});
  });

  it('nhãn ngày và giờ theo lịch Việt Nam', () => {
    expect(dayLabel('2027-03-01')).toEqual({ weekday: 'T2', day: '01/03' });
    expect(dayLabel('2027-03-07').weekday).toBe('CN');
    expect(bookingTime('2027-03-01T02:00:00.000Z')).toContain('09:00');
  });

  it('hết chỗ thì trả câu của máy chủ và yêu cầu tải lại giờ; mất mạng thì không', async () => {
    const input = {} as never;
    expect(await submitBooking('http://api', 'm', input, reply(409, { message: 'Giờ này vừa hết chỗ.' }))).toEqual({ ok: false, message: 'Giờ này vừa hết chỗ.', stale: true });
    const offline = await submitBooking('http://api', 'm', input, (async () => Promise.reject(new Error('x'))) as typeof fetch);
    expect(offline).toMatchObject({ ok: false, stale: false });
    expect(await submitBooking('http://api', 'm', input, reply(404, {}))).toMatchObject({ message: 'Cửa hàng đang tạm ngưng nhận lịch.' });
  });

  const query = { merchantId: 'm', serviceId: 's', date: '2027-03-01' };
  it('tải được ngày và giờ trống', async () => {
    const options = { enabled: true, dates: [query.date], staff: [] };
    expect(await loadBookingOptions('http://api', 'm', reply(200, options))).toEqual({ ok: true, data: options });
    expect(await loadSlots('http://api', query, reply(200, { slots: ['09:00'] }))).toEqual({ ok: true, data: ['09:00'] });
  });

  it.each([
    [404, { message: 'Không tìm thấy' }, 'Cửa hàng đang tạm ngưng nhận lịch.'],
    [409, { message: 'Chọn ngày khác.' }, 'Chọn ngày khác.'],
  ] as const)('tải ngày và giờ khi gặp lỗi %i', async (status, body, message) => {
    const error = { ok: false, message };
    expect(await loadBookingOptions('http://api', 'm', reply(status, body))).toEqual(error);
    expect(await loadSlots('http://api', query, reply(status, body))).toEqual(error);
  });

  it('giữ lời nhắc kiểm tra mạng nếu không có câu lỗi dùng được', async () => {
    for (const fetchFn of [reply(409, {}), reply(500, { message: 'Internal error' }), reply(200, {}), async () => { throw new Error(); }]) {
      expect(await loadBookingOptions('http://api', 'm', fetchFn)).toMatchObject({ message: expect.stringContaining('Kiểm tra mạng rồi thử lại') });
      expect(await loadSlots('http://api', query, fetchFn)).toMatchObject({ message: expect.stringContaining('Kiểm tra mạng rồi chọn lại ngày') });
    }
  });
});
