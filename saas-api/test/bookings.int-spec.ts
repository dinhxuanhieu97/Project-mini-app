import { disableFeature } from './feature-fixture';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BookingReceipt, ManageBooking, vnDate, vnInstant } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { AlertsService } from '../src/alerts/alerts.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, expectPaging, registerShop, resetDb, type Shop, publishDraft } from './helpers';

describe('Đặt lịch dịch vụ', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let alerts: AlertsService;
  const mailer = new CapturingMailSender();
  const alertClock = new TestClock();
  const bookingClock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ mailer, alertClock, bookingClock });
    http = request(app.getHttpServer());
    alerts = app.get(AlertsService);
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
  });

  /** Ngày hẹn: 3 ngày nữa theo lịch Việt Nam. */
  const date = () => vnDate(new Date(bookingClock.now().getTime() + 3 * 86_400_000));
  const settings = (patch: object = {}) => ({
    enabled: true,
    openDays: [0, 1, 2, 3, 4, 5, 6],
    openTime: '09:00',
    closeTime: '12:00',
    stepMinutes: 60,
    leadMinutes: 60,
    maxDaysAhead: 14,
    capacity: 1,
    reminderMinutes: 120,
    staff: [],
    ...patch,
  });
  const save = (s: Shop, patch: object = {}) => http.put('/v1/manage/bookings/settings').set(s.h).send(settings(patch));
  async function openShop(name = 'Luna Spa') {
    const s = await registerShop(http, name);
    await publishDraft(http, s.appId, s.h);
    const service = (await http.post('/v1/manage/content/service').set(s.h).send({ title: 'Chăm sóc da', data: { price: 300000, durationMin: 60 } }).expect(201)).body;
    return { ...s, serviceId: service.id as string };
  }
  type SpaShop = Awaited<ReturnType<typeof openShop>>;
  const body = (s: SpaShop, time: string, extra: object = {}) => ({ clientRef: randomUUID(), serviceId: s.serviceId, date: date(), time, customer: { name: 'Nguyễn An', phone: '0912 345 678' }, ...extra });
  const book = (s: SpaShop, b: object) => http.post('/v1/public/bookings').query({ merchantId: s.merchantId }).send(b);
  const slots = async (s: SpaShop, extra: object = {}) =>
    (await http.get('/v1/public/booking-slots').query({ merchantId: s.merchantId, serviceId: s.serviceId, date: date(), ...extra }).expect(200)).body.slots;
  const list = async (s: Shop, filter = 'open') => (await http.get('/v1/manage/bookings').set(s.h).query({ filter }).expect(200)).body.items;
  const setStatus = (s: Shop, id: string, status: string) => http.put(`/v1/manage/bookings/${id}/status`).set(s.h).send({ status });
  const mailOn = (s: Shop) =>
    http
      .put('/v1/manage/alerts')
      .set(s.h)
      .send({ enabled: true, smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: 'shop@example.com', smtpPassword: 'abcd', recipients: ['chu@example.com'], onNewOrder: true, onPaid: true, password: s.password })
      .expect(200);

  it('tắt đặt lịch vẫn xem và xử lý lịch đã đặt', async () => {
    const s = await openShop();
    await save(s).expect(200);
    const b = body(s, '09:00');
    await book(s,b).expect(201);
    await disableFeature(s,'bookings');
    for (const r of [save(s),http.post('/v1/manage/bookings').set(s.h),book(s,body(s,'10:00'))])
      expect((await r.expect(403)).body.code).toBe('FEATURE_DISABLED');
    await book(s,b).expect(201);
    await setStatus(s,(await list(s))[0].id,'confirmed').expect(200);
  });

  it('chưa bật thì không nhận đặt', async () => {
    const s = await openShop();
    const o = (await http.get('/v1/public/booking-options').query({ merchantId: s.merchantId }).expect(200)).body;
    expect(o).toEqual({ enabled: false, dates: [], staff: [] });
    expect((await book(s, body(s, '09:00')).expect(409)).body.code).toBe('BOOKING_UNAVAILABLE');
  });

  it('đặt lịch: giữ chỗ, gửi lại không tạo trùng, biên nhận không chứa thông tin cá nhân', async () => {
    const s = await openShop();
    await save(s).expect(200);
    expect(await slots(s)).toEqual(['09:00', '10:00', '11:00']);
    const input = body(s, '10:00', { note: 'Da nhạy cảm' });
    const r = (await book(s, input).expect(201)).body;
    expect(BookingReceipt.strict().safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ status: 'new', serviceName: 'Chăm sóc da', price: 300000, startsAt: vnInstant(date(), '10:00').toISOString() });
    expect(JSON.stringify(r)).not.toContain('912345678');
    expect((await book(s, input).expect(201)).body.code).toBe(r.code);
    expect(await slots(s)).toEqual(['09:00', '11:00']);
    expect((await book(s, body(s, '10:00')).expect(409)).body.code).toBe('SLOT_TAKEN');
    expect((await book(s, body(s, '10:30')).expect(409)).body.code).toBe('SLOT_TAKEN');
    const [m] = await list(s);
    expect(ManageBooking.safeParse(m).success).toBe(true);
    expect(m.customer.phone).toBe('0912345678');
    // Hủy thì giờ trống lại.
    await setStatus(s, m.id, 'cancelled').expect(200);
    expect(await slots(s)).toContain('10:00');
    expect(await list(s)).toEqual([]);
    expect(await list(s, 'cancelled')).toHaveLength(1);
  });

  it('hai khách bấm cùng lúc chỉ một người được giờ đó', async () => {
    const s = await openShop();
    await save(s).expect(200);
    const results = await Promise.all([book(s, body(s, '09:00')), book(s, body(s, '09:00', { customer: { name: 'Bình', phone: '0987654321' } }))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('nhân viên: tự gán người rảnh, chọn đúng người, tắt thì không nhận thêm', async () => {
    const s = await openShop();
    const saved = (await save(s, { staff: [{ name: 'Lan', active: true }, { name: 'Mai', active: true }] }).expect(200)).body.settings;
    const [lan, mai] = saved.staff;
    expect((await book(s, body(s, '09:00')).expect(201)).body.staffName).toBe('Lan');
    expect(await slots(s, { staffId: lan.id })).toEqual(['10:00', '11:00']);
    expect(await slots(s, { staffId: mai.id })).toEqual(['09:00', '10:00', '11:00']);
    expect((await book(s, body(s, '09:00')).expect(201)).body.staffName).toBe('Mai');
    expect(await slots(s)).toEqual(['10:00', '11:00']);
    const off = (await save(s, { staff: [lan] }).expect(200)).body.settings;
    expect(off.staff.find((m: { id: string }) => m.id === mai.id).active).toBe(false);
    expect((await book(s, body(s, '10:00', { staffId: mai.id })).expect(409)).body.code).toBe('SLOT_TAKEN');
  });

  it('một số điện thoại giữ tối đa 3 lịch sắp tới', async () => {
    const s = await openShop();
    await save(s, { capacity: 9 }).expect(200);
    for (const time of ['09:00', '10:00', '11:00']) await book(s, body(s, time)).expect(201);
    expect((await book(s, body(s, '09:00')).expect(429)).body.code).toBe('TOO_MANY_BOOKINGS');
  });

  it('chuyển trạng thái đúng chiều, chưa đến giờ không đánh dấu hoàn thành', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await book(s, body(s, '09:00')).expect(201);
    const [m] = await list(s);
    await setStatus(s, m.id, 'done').expect(409);
    await setStatus(s, m.id, 'confirmed').expect(200);
    expect((await setStatus(s, m.id, 'no_show').expect(409)).body.code).toBe('TOO_EARLY');
    bookingClock.advance(4 * 86_400_000);
    // Token đăng nhập dùng đồng hồ riêng nên vẫn còn hạn.
    await setStatus(s, m.id, 'done').expect(200);
    bookingClock.advance(-4 * 86_400_000);
  });

  it('thư: báo lịch mới, nhắc trước giờ hẹn đúng một lần, lịch hủy thì không nhắc', async () => {
    const s = await openShop();
    await save(s, { capacity: 5 }).expect(200);
    await mailOn(s);
    await book(s, body(s, '09:00')).expect(201);
    await book(s, body(s, '10:00')).expect(201);
    await alerts.dispatchDue();
    expect(mailer.sent).toHaveLength(2);
    expect(mailer.sent[0]!.message.subject).toContain('Lịch hẹn mới');
    expect(mailer.sent[0]!.message.text).toContain('0912***678');

    const [a, b] = await list(s);
    await setStatus(s, a.id, 'confirmed').expect(200);
    await setStatus(s, b.id, 'confirmed').expect(200);
    await setStatus(s, b.id, 'cancelled').expect(200);
    mailer.sent.length = 0;
    await alerts.dispatchDue();
    expect(mailer.sent).toHaveLength(0);
    // Tới 119 phút trước giờ hẹn của lịch thứ nhất, qua cả hạn nhắc của hai lịch.
    const target = vnInstant(date(), '09:00').getTime() - 59 * 60_000;
    alertClock.advance(target - alertClock.now().getTime());
    await alerts.dispatchDue();
    await alerts.dispatchDue();
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.message.subject).toContain(`Sắp đến lịch hẹn ${a.code}`);
    alertClock.advance(Date.now() - alertClock.now().getTime());
  });

  it('tách giữa các shop: không đọc, đổi, hay dùng nhân viên, dịch vụ của shop khác', async () => {
    const a = await openShop('A');
    const b = await openShop('B');
    const sa = (await save(a, { staff: [{ name: 'Lan', active: true }] }).expect(200)).body.settings;
    await save(b).expect(200);
    await book(a, body(a, '09:00')).expect(201);
    const [m] = await list(a);
    expect(await list(b)).toEqual([]);
    await setStatus(b, m.id, 'confirmed').expect(404);
    await save(b, { staff: [{ id: sa.staff[0].id, name: 'Chiếm', active: true }] }).expect(400);
    await book(b, body(b, '09:00', { serviceId: a.serviceId })).expect(409);
    await http.get('/v1/manage/bookings').set({ ...b.h, 'x-merchant-id': a.merchantId }).expect(403);
    expect((await http.get('/v1/manage/bookings/settings').set(a.h).expect(200)).body.settings.staff[0].name).toBe('Lan');
    const db = await appRoleClient();
    expect((await db.query('SELECT * FROM bookings')).rowCount).toBe(0);
    await expect(db.query('DELETE FROM bookings')).rejects.toThrow(/permission denied/);
    await expect(db.query('UPDATE bookings SET price = 0')).rejects.toThrow(/permission denied/);
    await db.end();
  });

  const walkIn = (s: SpaShop, time: string, extra: object = {}) => ({ clientRef: randomUUID(), serviceId: s.serviceId, date: date(), time, customer: { name: 'Chị Hoa' }, ...extra });
  const add = (s: Shop, b: object) => http.post('/v1/manage/bookings').set(s.h).send(b);

  it('shop tự thêm lịch: xác nhận ngay, ngoài giờ mở cửa cũng được, không cần số điện thoại hay bật đặt online', async () => {
    const s = await openShop();
    const input = walkIn(s, '20:15');
    const r = (await add(s, input).expect(201)).body;
    expect(ManageBooking.strict().safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ status: 'confirmed', source: 'shop', customer: { name: 'Chị Hoa' }, startsAt: vnInstant(date(), '20:15').toISOString() });
    expect(r.customer.phone).toBeUndefined();
    expect((await add(s, input).expect(201)).body.id).toBe(r.id);
    expect(await list(s)).toHaveLength(1);
  });

  it('lịch shop thêm giữ chỗ: không trùng, khách online không còn thấy giờ đó', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await add(s, walkIn(s, '09:30')).expect(201);
    expect(await slots(s)).toEqual(['11:00']);
    expect((await add(s, walkIn(s, '10:00')).expect(409)).body.code).toBe('SLOT_TAKEN');
    expect((await book(s, body(s, '09:00')).expect(409)).body.code).toBe('SLOT_TAKEN');
    await book(s, body(s, '11:00')).expect(201);
    expect((await add(s, walkIn(s, '11:30')).expect(409)).body.code).toBe('SLOT_TAKEN');
  });

  it('lịch shop thêm theo nhân viên: chọn người, hết người thì từ chối', async () => {
    const s = await openShop();
    const staff = (await save(s, { staff: [{ name: 'Lan', active: true }, { name: 'Mai', active: true }] }).expect(200)).body.settings.staff;
    const mai = staff[1].id;
    expect((await add(s, walkIn(s, '09:00', { staffId: mai })).expect(201)).body.staffName).toBe('Mai');
    expect((await add(s, walkIn(s, '09:30', { staffId: mai })).expect(409)).body.code).toBe('SLOT_TAKEN');
    expect((await add(s, walkIn(s, '09:30')).expect(201)).body.staffName).toBe('Lan');
    await add(s, walkIn(s, '09:45')).expect(409);
    await add(s, walkIn(s, '11:00', { staffId: randomUUID() })).expect(400);
  });

  it('lịch shop thêm: chặn ngày quá xa, không báo như lịch mới, vẫn nhắc, không ăn hạn mức của khách', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await mailOn(s).expect(200);
    const day = (n: number) => vnDate(new Date(bookingClock.now().getTime() + n * 86_400_000));
    await add(s, walkIn(s, '09:00', { date: day(-3) })).expect(400);
    await add(s, walkIn(s, '09:00', { date: day(400) })).expect(400);

    await book(s, body(s, '09:00')).expect(201);
    const customer = { name: 'Nguyễn An', phone: '0912345678' };
    for (const n of [4, 5, 6]) await add(s, walkIn(s, '09:00', { date: day(n), customer })).expect(201);
    const summary = (await http.get('/v1/manage/bookings/summary').set(s.h).expect(200)).body;
    expect(summary.newCount).toBe(1);
    expect(summary.latest.status).toBe('new');
    await book(s, body(s, '10:00')).expect(201);

    // 07:30 ngày hẹn đầu tiên shop thêm: đã qua mốc nhắc (07:00) của đúng một lịch.
    const jump = vnInstant(day(4), '07:30').getTime() - alertClock.now().getTime();
    alertClock.advance(jump);
    mailer.sent.length = 0;
    await alerts.dispatchDue();
    alertClock.advance(-jump);
    const reminders = mailer.sent.filter((m) => m.message.subject.includes('Sắp đến lịch hẹn'));
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.message.text).toContain('0912***678');
    expect(mailer.sent).toHaveLength(1);
  });

  it('shop khác không thêm được lịch bằng dịch vụ hay nhân viên của shop này', async () => {
    const a = await openShop();
    const b = await openShop('Shop B');
    const staffA = (await save(a, { staff: [{ name: 'Lan', active: true }] }).expect(200)).body.settings.staff[0].id;
    expect((await add(b, walkIn(a, '09:00')).expect(409)).body.code).toBe('SERVICE_UNAVAILABLE');
    await add(b, walkIn(b, '09:00', { staffId: staffA })).expect(400);
    await http.post('/v1/manage/bookings').set({ ...b.h, 'x-merchant-id': a.merchantId }).send(walkIn(a, '09:00')).expect(403);
    await http.post('/v1/manage/bookings').send(walkIn(a, '09:00')).expect(401);
    expect(await list(a)).toHaveLength(0);
    expect(await list(b)).toHaveLength(0);
  });

  const move = (s: Shop, b: { id: string; startsAt: string; staffId?: string }, time: string, extra: object = {}) =>
    http.put(`/v1/manage/bookings/${b.id}/time`).set(s.h).send({ date: date(), time, previousStartsAt: b.startsAt, previousStaffId: b.staffId ?? null, ...extra });

  it('đổi giờ: giữ mã và trạng thái, trả lại giờ cũ, khách thấy giờ mới', async () => {
    const s = await openShop();
    await save(s).expect(200);
    const input = body(s, '09:00');
    await book(s, input).expect(201);
    const [b] = await list(s);
    expect(b.rescheduled).toBeUndefined();
    const moved = (await move(s, b, '11:00').expect(200)).body;
    expect(ManageBooking.strict().safeParse(moved).success).toBe(true);
    expect(moved).toMatchObject({ id: b.id, code: b.code, status: 'new', rescheduled: true, startsAt: vnInstant(date(), '11:00').toISOString() });
    expect(await slots(s)).toEqual(['09:00', '10:00']);
    const seen = (await http.get(`/v1/public/bookings/${input.clientRef}`).query({ merchantId: s.merchantId }).expect(200)).body;
    expect(seen).toMatchObject({ startsAt: moved.startsAt, rescheduled: true });
    // Gửi lại cùng yêu cầu thì không lỗi; yêu cầu khác dựa trên giờ cũ thì bị từ chối.
    await move(s, b, '11:00').expect(200);
    expect((await move(s, b, '10:00').expect(409)).body.code).toBe('BOOKING_CHANGED');
    // Dời lệch nửa tiếng, đè lên chính nó, vẫn được.
    await move(s, moved, '10:30').expect(200);
  });

  it('đổi giờ: không đè lịch khác, đổi người, lịch đã đóng thì thôi', async () => {
    const s = await openShop();
    const staff = (await save(s, { staff: [{ name: 'Lan', active: true }, { name: 'Mai', active: true }] }).expect(200)).body.settings.staff;
    const [lan, mai] = staff.map((m: { id: string }) => m.id);
    const a = (await add(s, walkIn(s, '09:00', { staffId: mai })).expect(201)).body;
    await add(s, walkIn(s, '10:00', { staffId: mai })).expect(201);
    // Mai bận lúc 10:00: chọn đích danh thì từ chối, để trống thì chuyển cho người rảnh.
    expect((await move(s, a, '10:00', { staffId: mai }).expect(409)).body.code).toBe('SLOT_TAKEN');
    const toLan = (await move(s, a, '10:00').expect(200)).body;
    expect(toLan.staffName).toBe('Lan');
    // Chỉ đổi người, giữ giờ: không ghi "đã đổi giờ" thêm cho lịch chưa từng đổi giờ.
    const c = (await add(s, walkIn(s, '11:00', { staffId: lan })).expect(201)).body;
    const onlyStaff = (await move(s, c, '11:00', { staffId: mai }).expect(200)).body;
    expect(onlyStaff.staffName).toBe('Mai');
    expect(onlyStaff.rescheduled).toBeUndefined();
    // Giữ người cũ khi người đó rảnh.
    expect((await move(s, onlyStaff, '15:00').expect(200)).body.staffName).toBe('Mai');
    await move(s, toLan, '14:00', { staffId: randomUUID() }).expect(400);
    await move(s, toLan, '14:00', { date: vnDate(new Date(bookingClock.now().getTime() - 3 * 86_400_000)) }).expect(400);
    await setStatus(s, toLan.id, 'cancelled').expect(200);
    expect((await move(s, toLan, '14:00').expect(409)).body.code).toBe('BOOKING_CLOSED');
  });

  it('hai người cùng đổi nhân viên của một lịch, giữ giờ: người sau bị từ chối, không ghi đè', async () => {
    const s = await openShop();
    const staff = (await save(s, { staff: ['Lan', 'Mai', 'Hoa'].map((name) => ({ name, active: true })) }).expect(200)).body.settings.staff;
    const [lan, mai, hoa] = staff.map((m: { id: string }) => m.id);
    const seen = (await add(s, walkIn(s, '09:00', { staffId: lan })).expect(201)).body;
    expect(seen.staffId).toBe(lan);
    // Cả hai mở form khi lịch còn của Lan.
    const both = await Promise.all([move(s, seen, '09:00', { staffId: mai }), move(s, seen, '09:00', { staffId: hoa })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const won = both.find((r) => r.status === 200)!.body;
    expect(both.find((r) => r.status === 409)!.body.code).toBe('BOOKING_CHANGED');
    expect((await list(s))[0]).toMatchObject({ staffId: won.staffId, staffName: won.staffName });
    // Đổi giờ dựa trên người cũ cũng bị từ chối; mất mạng rồi gửi lại đúng yêu cầu đã áp dụng thì không lỗi.
    expect((await move(s, seen, '11:00').expect(409)).body.code).toBe('BOOKING_CHANGED');
    expect((await move(s, seen, '09:00', { staffId: won.staffId }).expect(200)).body.staffId).toBe(won.staffId);
    // Tải lại rồi đổi thì được.
    expect((await move(s, won, '09:00', { staffId: lan }).expect(200)).body.staffName).toBe('Lan');
  });

  it('đổi giờ: thư nhắc theo giờ mới, đúng một lần, không gửi theo giờ cũ', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await mailOn(s).expect(200);
    const a = (await add(s, walkIn(s, '09:00')).expect(201)).body;
    const later = (await move(s, a, '11:00').expect(200)).body;
    const sentAt = async (time: string) => {
      const jump = vnInstant(date(), time).getTime() - alertClock.now().getTime();
      alertClock.advance(jump);
      mailer.sent.length = 0;
      await alerts.dispatchDue();
      alertClock.advance(-jump);
      return mailer.sent.map((m) => m.message.text);
    };
    // 07:30: mốc nhắc cũ (07:00) đã qua, mốc mới (09:00) chưa tới.
    expect(await sentAt('07:30')).toHaveLength(0);
    const mails = await sentAt('09:30');
    expect(mails).toHaveLength(1);
    expect(mails[0]).toContain('11:00');
    // Đổi lại sau khi đã nhắc: được nhắc lần nữa theo giờ mới.
    await move(s, later, '11:30').expect(200);
    expect(await sentAt('09:45')).toHaveLength(1);
    expect(await sentAt('09:50')).toHaveLength(0);
  });

  /** Chạy tác vụ gửi thư như thể đang là `time` của ngày hẹn; trả nội dung các thư đã gửi. */
  const mailsAt = async (time: string) => {
    const jump = vnInstant(date(), time).getTime() - alertClock.now().getTime();
    alertClock.advance(jump);
    mailer.sent.length = 0;
    await alerts.dispatchDue();
    alertClock.advance(-jump);
    return mailer.sent.map((m) => m.message.text);
  };

  it('bỏ thư đã nhận trong lô nếu giờ hẹn đổi trước khi soạn thư', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await mailOn(s).expect(200);
    const a = (await add(s, walkIn(s, '09:00')).expect(201)).body;
    const b = (await add(s, walkIn(s, '10:00')).expect(201)).body;
    let firstCode!: (text: string) => void;
    let release!: () => void;
    const first = new Promise<string>((resolve) => { firstCode = resolve; });
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const send = mailer.send.bind(mailer);
    const spy = jest.spyOn(mailer, 'send').mockImplementationOnce(async (config, message) => {
      firstCode(message.text);
      await hold;
      await send(config, message);
    });
    const dispatch = mailsAt('08:05');
    try {
      const text = await first;
      const toMove = text.includes(a.code) ? b : a;
      await move(s, toMove, '11:30').expect(200);
      release();
      expect(await dispatch).toHaveLength(1);
      expect(await mailsAt('09:20')).toHaveLength(0);
      expect(await mailsAt('09:45')).toEqual([expect.stringContaining(toMove.code)]);
    } finally {
      release();
      await dispatch;
      spy.mockRestore();
    }
  });

  it('bật email sau khi lịch đã xác nhận: vẫn được nhắc, đúng một lần', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await add(s, walkIn(s, '11:00')).expect(201);
    await mailOn(s).expect(200);
    await mailOn(s).expect(200);
    await save(s).expect(200);
    expect(await mailsAt('09:30')).toHaveLength(1);
    // Lưu lại cài đặt sau khi đã nhắc (đồng hồ đã qua mốc nhắc) không gửi thêm.
    const jump = vnInstant(date(), '09:35').getTime() - bookingClock.now().getTime();
    const day = date();
    bookingClock.advance(jump);
    alertClock.advance(jump);
    await save(s).expect(200);
    await mailOn(s).expect(200);
    mailer.sent.length = 0;
    await alerts.dispatchDue();
    bookingClock.advance(-jump);
    alertClock.advance(-jump);
    expect(date()).toBe(day);
    expect(mailer.sent).toHaveLength(0);
  });

  it('giảm thời gian báo trước không gửi lại thư đã gửi cho cùng giờ hẹn', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await mailOn(s).expect(200);
    await add(s, walkIn(s, '11:00')).expect(201);
    expect(await mailsAt('09:15')).toHaveLength(1);
    const jump = vnInstant(date(), '09:30').getTime() - bookingClock.now().getTime();
    bookingClock.advance(jump);
    alertClock.advance(jump);
    try {
      await save(s, { reminderMinutes: 60 }).expect(200);
      alertClock.advance(45 * 60_000);
      try {
        mailer.sent.length = 0;
        await alerts.dispatchDue();
        expect(mailer.sent).toHaveLength(0);
      } finally {
        alertClock.advance(-45 * 60_000);
      }
    } finally {
      bookingClock.advance(-jump);
      alertClock.advance(-jump);
    }
  });

  it('đổi số phút nhắc áp dụng cho lịch đã xác nhận; tắt nhắc thì thôi', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await mailOn(s).expect(200);
    await add(s, walkIn(s, '11:00')).expect(201);
    // 2 giờ → 1 giờ: mốc 09:00 không còn gửi, mốc mới 10:00.
    await save(s, { reminderMinutes: 60 }).expect(200);
    expect(await mailsAt('09:30')).toHaveLength(0);
    await save(s, { reminderMinutes: 0 }).expect(200);
    expect(await mailsAt('10:30')).toHaveLength(0);
    await save(s, { reminderMinutes: 60 }).expect(200);
    expect(await mailsAt('10:30')).toHaveLength(1);
  });

  it('mốc nhắc mới đã trôi qua thì giữ thư đang chờ, và không gửi bù', async () => {
    const s = await openShop();
    await save(s, { reminderMinutes: 60 }).expect(200);
    await mailOn(s).expect(200);
    await add(s, walkIn(s, '11:00')).expect(201);
    // Đang là 09:30 ngày hẹn: mốc mới (09:00) đã qua, thư chờ lúc 10:00 phải còn.
    const jump = vnInstant(date(), '09:30').getTime() - bookingClock.now().getTime();
    const day = date();
    bookingClock.advance(jump);
    await save(s, { reminderMinutes: 120 }).expect(200);
    bookingClock.advance(-jump);
    expect(date()).toBe(day);
    expect(await mailsAt('09:45')).toHaveLength(0);
    expect(await mailsAt('10:05')).toHaveLength(1);
  });

  it('lưu cài đặt của shop này không đụng thư nhắc của shop khác', async () => {
    const a = await openShop();
    const b = await openShop('Shop B');
    await save(a).expect(200);
    await mailOn(a).expect(200);
    await add(a, walkIn(a, '11:00')).expect(201);
    await save(b, { reminderMinutes: 0 }).expect(200);
    await mailOn(b).expect(200);
    expect(await mailsAt('09:30')).toHaveLength(1);
  });

  it('đổi giờ: shop khác không đổi được; STAFF đổi được', async () => {
    const a = await openShop();
    const b = await openShop('Shop B');
    const x = (await add(a, walkIn(a, '09:00')).expect(201)).body;
    await move(b, x, '10:00').expect(404);
    await http.put(`/v1/manage/bookings/${x.id}/time`).send({ date: date(), time: '10:00', previousStartsAt: x.startsAt, previousStaffId: null }).expect(401);
    expect((await list(a))[0].startsAt).toBe(x.startsAt);
    const other = await registerShop(http, 'Nhân viên');
    await addMember(a.merchantId, other.userId, 'STAFF');
    await move({ ...a, h: { ...other.h, 'x-merchant-id': a.merchantId } }, x, '10:00').expect(200);
    const db = await appRoleClient();
    await expect(db.query('UPDATE bookings SET service_name = \'x\'')).rejects.toThrow(/permission denied/);
    await db.end();
  });

  it('STAFF xử lý lịch được nhưng không đổi cài đặt', async () => {
    const s = await openShop();
    await save(s).expect(200);
    await book(s, body(s, '09:00')).expect(201);
    const other = await registerShop(http, 'Khác');
    await addMember(s.merchantId, other.userId, 'STAFF');
    const h = { ...other.h, 'x-merchant-id': s.merchantId };
    const [m] = (await http.get('/v1/manage/bookings').set(h).expect(200)).body.items;
    await http.put(`/v1/manage/bookings/${m.id}/status`).set(h).send({ status: 'confirmed' }).expect(200);
    await http.put('/v1/manage/bookings/settings').set(h).send(settings()).expect(403);
    await http.get('/v1/manage/bookings/settings').set(h).expect(200);
  });

  describe('danh sách lịch (S349)', () => {
    /** Chèn thẳng bằng kết nối quản trị: `hours` là giờ bắt đầu so với bây giờ, lịch dài 30 phút. */
    async function seed(s: Shop, hours: number[]) {
      const db = new Client({ connectionString: TEST_DB_ADMIN_URL });
      await db.connect();
      try {
        for (const h of hours) {
          const start = new Date(bookingClock.now().getTime() + h * 3_600_000);
          const id = randomUUID();
          await db.query(
            `INSERT INTO bookings (id, merchant_id, code, client_ref, service_id, service_name, price, duration_min, starts_at, ends_at, customer_name, status, source)
             VALUES ($1, $2, $3, $4, $5, 'Cắt tóc', 1000, 30, $6, $7, 'Khách', 'confirmed', 'shop')`,
            [id, s.merchantId, `LH-${id.slice(0, 8)}`, randomUUID(), randomUUID(), start, new Date(start.getTime() + 30 * 60_000)],
          );
        }
      } finally {
        await db.end();
      }
    }
    const page = async (s: Shop, query: object = {}) => (await http.get('/v1/manage/bookings').set(s.h).query(query).expect(200)).body;
    const pageOf = (s: Shop, filter: string) => (query: object) => http.get('/v1/manage/bookings').set(s.h).query({ filter, ...query });
    const range = (n: number, from: (i: number) => number) => Array.from({ length: n }, (_, i) => from(i));

    it('hơn 200 lịch cũ chưa đóng không che lịch sắp tới; lịch đang làm vẫn ở Đang chờ', async () => {
      const s = await registerShop(http, 'Đông khách');
      await seed(s, [...range(210, (i) => -2 - i), -0.25, 1, 2]);
      const open = await page(s);
      expect(open.items).toHaveLength(3);
      expect(open.overdueCount).toBe(210);
      expect(open).toMatchObject({ total: 3, page: 1 });
      const overdue: ManageBooking[] = await expectPaging(pageOf(s, 'overdue'), 210);
      expect(overdue[0]!.startsAt > overdue[209]!.startsAt).toBe(true);
    });

    it('phân trang không sót, không trùng khi nhiều lịch cùng giờ', async () => {
      const s = await registerShop(http, 'Cùng giờ');
      await seed(s, [...range(60, () => 5), ...range(10, (i) => 6 + i)]);
      const open: ManageBooking[] = await expectPaging(pageOf(s, 'open'), 70);
      expect(open.map((b) => b.startsAt)).toEqual(open.map((b) => b.startsAt).sort());
    });

    it('số đếm không lẫn lịch của cửa hàng khác', async () => {
      const a = await registerShop(http, 'A');
      const b = await registerShop(http, 'B');
      await seed(a, range(25, (i) => 1 + i));
      await seed(b, [2]);
      expect(await page(b, { page: 2 })).toMatchObject({ total: 1, page: 1 });
      expect((await page(b)).items).toHaveLength(1);
    });
  });
});
