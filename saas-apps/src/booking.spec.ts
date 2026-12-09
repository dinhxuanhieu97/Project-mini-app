import { bookingTime, checkBooking, dayLabel, loadSlots, submitBooking } from './booking';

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
    expect(await loadSlots('http://api', { merchantId: 'm', serviceId: 's', date: '2027-03-01' }, reply(200, { slots: ['09:00'] }))).toEqual(['09:00']);
    expect(await loadSlots('http://api', { merchantId: 'm', serviceId: 's', date: '2027-03-01' }, reply(409, {}))).toBeUndefined();
  });
});
