import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AlertSettings, OrderSummary } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { AlertsService, ALERT_MAX_ATTEMPTS } from '../src/alerts/alerts.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop, publishDraft } from './helpers';
import { Client } from 'pg';

describe('Báo đơn mới cho chủ shop', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let alerts: AlertsService;
  const mailer = new CapturingMailSender();
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ mailer, alertClock: clock, orders: { perIp: 1000, perPhonePerHour: 100 }, limits: { testMailPerShop: 3 } });
    http = request(app.getHttpServer());
    alerts = app.get(AlertsService);
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
  });

  async function openShop(name = 'Luna Spa') {
    const s = await registerShop(http, name);
    await publishDraft(http, s.appId, s.h);
    return s;
  }
  const config = (s: Shop, patch: object = {}) => ({
    enabled: true,
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpUser: 'shop@example.com',
    smtpPassword: 'abcd efgh ijkl mnop',
    recipients: ['chu@example.com'],
    onNewOrder: true,
    onPaid: true,
    password: s.password,
    ...patch,
  });
  const save = (s: Shop, patch: object = {}) => http.put('/v1/manage/alerts').set(s.h).send(config(s, patch));
  async function order(s: Shop, price = 100000, paymentMethod = 'cod') {
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Serum', data: { price } }).expect(201)).body;
    return (
      await http
        .post('/v1/public/orders')
        .query({ merchantId: s.merchantId })
        .send({ clientRef: randomUUID(), items: [{ productId: p.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi, Quận 1' }, expectedTotal: price, paymentMethod })
        .expect(201)
    ).body;
  }
  const settings = async (s: Shop) => (await http.get('/v1/manage/alerts').set(s.h).expect(200)).body.settings;

  it('lưu cấu hình: không trả lại mật khẩu SMTP, mật khẩu lưu dạng mã hóa, giữ khi bỏ trống', async () => {
    const s = await openShop();
    const saved = (await save(s).expect(200)).body.settings;
    expect(AlertSettings.strict().safeParse(saved).success).toBe(true);
    expect(JSON.stringify(saved)).not.toContain('abcd');
    const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await c.connect();
    const row = (await c.query('SELECT smtp_password_enc FROM alert_settings')).rows[0];
    await c.end();
    expect(row.smtp_password_enc).not.toContain('abcdefgh');
    await save(s, { smtpPassword: undefined, recipients: ['moi@example.com'] }).expect(200);
    await save(s, { smtpPassword: undefined, smtpUser: 'khac@example.com' }).expect(400);
    await save(s, { smtpHost: '127.0.0.1' }).expect(400);
    await save(s, { smtpHost: 'mail.internal' }).expect(400);
    expect((await save(s, { password: 'sai' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
    await http.post('/v1/manage/alerts/test').set(s.h).expect(200);
    expect(mailer.sent.at(-1)!.config.password).toBe('abcdefghijklmnop');
    expect(mailer.sent.at(-1)!.message.to).toEqual(['moi@example.com']);
  });

  it('thư thử: mỗi cửa hàng 3 lần mỗi giờ (mặc định 5); cửa hàng khác không bị ảnh hưởng', async () => {
    const [a, b] = [await openShop(), await openShop('Mai')];
    const test = (s: Shop) => http.post('/v1/manage/alerts/test').set(s.h);
    await test(a).expect(400); // chưa cài email thì không tính lượt
    await save(a).expect(200);
    await save(b).expect(200);
    for (let i = 0; i < 3; i++) await test(a).expect(200);
    const r = await test(a).expect(429);
    expect(r.body.message).toMatch(/1 giờ/);
    expect(mailer.sent).toHaveLength(3);
    await test(b).expect(200);
  });

  it('đơn mới gửi đúng một thư, che số điện thoại, không gửi địa chỉ', async () => {
    const s = await openShop();
    await order(s); // chưa cài email: không xếp hàng
    await save(s).expect(200);
    const o = await order(s);
    expect(await alerts.dispatchDue()).toBe(1);
    expect(await alerts.dispatchDue()).toBe(0);
    const { subject, text } = mailer.sent[0]!.message;
    expect(subject).toBe(`[Luna Spa] Đơn mới ${o.code}: 100.000đ`);
    expect(text).toContain('0912***678');
    expect(text).toContain('http://portal.test/orders');
    expect(text).not.toContain('0912345678');
    expect(text).not.toContain('Lê Lợi');
    expect((await settings(s)).lastSentAt).toBeDefined();
  });

  it('đơn có biến thể: thư ghi rõ biến thể khách chọn để chủ shop biết giao loại nào', async () => {
    const s = await openShop();
    await save(s).expect(200);
    const v = { id: randomUUID(), name: 'Chai 500ml', price: 165000 };
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Dầu gội', data: { variants: [v] } }).expect(201)).body;
    await http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: randomUUID(), items: [{ productId: p.id, variantId: v.id, quantity: 2 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi, Quận 1' }, expectedTotal: 330000 })
      .expect(201);
    expect(await alerts.dispatchDue()).toBe(1);
    expect(mailer.sent[0]!.message.text).toContain('- 2 × Dầu gội (Chai 500ml)');
  });

  it('đơn chuyển khoản đủ tiền thì báo thêm một thư; tắt loại nào thì không gửi loại đó', async () => {
    const s = await openShop();
    const key = (await http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: '0000011111', accountName: 'X', password: s.password }).expect(200)).body.webhookKey;
    await save(s, { onNewOrder: false }).expect(200);
    const o = await order(s, 5000, 'bank');
    const pay = (id: number, transferAmount: number) =>
      http
        .post('/v1/public/webhooks/sepay')
        .query({ merchantId: s.merchantId })
        .set('authorization', `Apikey ${key}`)
        .send({ id, transactionDate: '2026-01-05 10:00:00', accountNumber: '0000011111', content: o.transfer.content, transferType: 'in', transferAmount })
        .expect(200);
    await pay(1, 3000);
    expect(await alerts.dispatchDue()).toBe(0);
    await pay(2, 2000);
    await pay(3, 2000); // chuyển dư: không báo đủ tiền lần nữa, chỉ nhắc khoản cần kiểm tra
    expect(await alerts.dispatchDue()).toBe(2);
    expect(mailer.sent.map((m) => m.message.subject).sort()).toEqual([`[Luna Spa] Khoản 2.000đ cần kiểm tra`, `[Luna Spa] Đã nhận đủ tiền đơn ${o.code}: 5.000đ`]);
  });

  it('gửi lỗi thì thử lại giãn dần rồi bỏ, lỗi hiện cho chủ shop; đơn vẫn đặt được', async () => {
    const s = await openShop();
    await save(s).expect(200);
    mailer.failWith = 'Máy chủ từ chối đăng nhập.';
    await order(s);
    for (let i = 0; i < ALERT_MAX_ATTEMPTS; i++) {
      expect(await alerts.dispatchDue()).toBe(0);
      expect((await settings(s)).lastError).toBe('Máy chủ từ chối đăng nhập.');
      clock.advance(20 * 60_000);
    }
    mailer.failWith = null;
    expect(await alerts.dispatchDue()).toBe(0);
    expect((await http.post('/v1/manage/alerts/test').set(s.h).expect(200)).body.sentTo).toEqual(['chu@example.com']);
  });

  it('tổng quan đơn mới cho Portal, STAFF xem được nhưng không xem cấu hình email', async () => {
    const s = await openShop();
    const empty = (await http.get('/v1/manage/orders/summary').set(s.h).expect(200)).body;
    expect(empty).toEqual({ newCount: 0 });
    const o = await order(s);
    const summary = (await http.get('/v1/manage/orders/summary').set(s.h).expect(200)).body;
    expect(OrderSummary.safeParse(summary).success).toBe(true);
    expect(summary).toMatchObject({ newCount: 1, latest: { code: o.code } });
    const staff = await registerShop(http);
    await addMember(s.merchantId, staff.userId, 'STAFF');
    const h = { ...staff.h, 'x-merchant-id': s.merchantId };
    await http.get('/v1/manage/orders/summary').set(h).expect(200);
    await http.get('/v1/manage/alerts').set(h).expect(403);
  });

  it('chéo tenant: mỗi shop chỉ nhận thư của mình; role ứng dụng không đọc được hàng đợi khi chưa đặt shop', async () => {
    const a = await openShop('Shop A');
    const b = await openShop('Shop B');
    await save(a, { recipients: ['a@example.com'] }).expect(200);
    await save(b, { recipients: ['b@example.com'] }).expect(200);
    const oa = await order(a);
    expect((await http.get('/v1/manage/orders/summary').set(b.h)).body).toEqual({ newCount: 0 });
    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT 1 FROM alert_events')).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM alert_settings')).rowCount).toBe(0);
      await expect(c.query('DELETE FROM alert_events')).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
    expect(await alerts.dispatchDue()).toBe(1);
    expect(mailer.sent.map((m) => [m.message.to[0], m.message.subject.includes(oa.code)])).toEqual([['a@example.com', true]]);
  });
});
