import { enableFeature } from './feature-fixture';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AlertsService } from '../src/alerts/alerts.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { AccountService } from '../src/auth/account.service';
import { TestClock, addMember, adminSql, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

/** ADR-006, bước 7: thư theo ngôn ngữ của tài khoản; thư do chính người nhận thao tác theo trình duyệt (S547). */
describe('Thư theo ngôn ngữ', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();

  beforeAll(async () => {
    app = await createTestApp({ clock, alertClock: clock, mailer, platformSmtp: true, orders: { perIp: 1000, perPhonePerHour: 100 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
  });

  const last = () => mailer.sent.at(-1)!.message;
  const bearer = (s: Shop) => ({ authorization: s.h.authorization });
  const setLocale = (s: Shop, locale: unknown) => http.post('/v1/auth/locale').set(bearer(s)).send({ locale });
  const localeOf = async (s: Shop) => (await http.get('/v1/auth/me').set(bearer(s)).expect(200)).body.user.locale;
  const register = (email: string, h: Record<string, string> = {}) =>
    http.post('/v1/auth/register').set(h).send({ email, password: 'mat-khau-du-dai-1', name: 'Lan', shopName: 'Luna' }).expect(201);

  it('đăng ký: ngôn ngữ theo header của Portal, thư xác minh cùng ngôn ngữ; mặc định tiếng Việt', async () => {
    const en = (await register('en@example.com', { 'x-locale': 'en' })).body;
    expect(en.user.locale).toBe('en');
    expect(last().subject).toBe('[Mini App Portal] Verify your email');
    expect((await register('la@example.com', { 'x-locale': 'fr', 'accept-language': 'en' })).body.user.locale).toBe('vi');
    expect(last().subject).toBe('[Mini App Portal] Xác minh email');
    const login = (await http.post('/v1/auth/login').send({ email: 'en@example.com', password: 'mat-khau-du-dai-1' }).expect(200)).body;
    expect(login.user.locale).toBe('en');
  });

  it('đổi ngôn ngữ: phải đăng nhập, chỉ nhận ba ngôn ngữ, chỉ đổi tài khoản của mình', async () => {
    const a = await registerShop(http, 'A', 'a@example.com');
    const b = await registerShop(http, 'B', 'b@example.com');
    await http.post('/v1/auth/locale').send({ locale: 'en' }).expect(401);
    for (const bad of ['fr', '', null, ['en']]) await setLocale(a, bad).expect(400);
    await http.post('/v1/auth/locale').set(bearer(a)).send({ locale: 'en', userId: b.userId }).expect(400);
    expect((await setLocale(a, 'zh-CN').expect(200)).body).toEqual({ locale: 'zh-CN' });
    expect([await localeOf(a), await localeOf(b)]).toEqual(['zh-CN', 'vi']);
  });

  it('quên mật khẩu theo trình duyệt đang gõ; không có header thì theo tài khoản', async () => {
    const a = await registerShop(http, 'A', 'a@example.com');
    await setLocale(a, 'en').expect(200);
    await http.post('/v1/auth/password/forgot').set('x-locale', 'zh-CN').send({ email: 'a@example.com' }).expect(202);
    await app.get(AccountService).idle();
    expect(last().subject).toBe('[Mini App Portal] 重置密码');
    const token = /token=([\w-]+)/.exec(last().text)![1];
    await http.post('/v1/auth/password/reset').send({ token, password: 'mat-khau-moi-dai-2' }).expect(200);
    expect(last().subject).toBe('[Mini App Portal] Your password was changed');
  });

  it('thư mời: người đã có tài khoản theo ngôn ngữ của họ, chưa có thì theo người mời', async () => {
    const owner = await registerShop(http, 'Luna Spa', 'chu@example.com');
    await setLocale(owner, 'en').expect(200);
    const lan = await registerShop(http, 'Shop Lan', 'lan@example.com');
    await setLocale(lan, 'zh-CN').expect(200);
    await enableFeature(owner, 'members');
    const invite = (email: string) => http.post('/v1/manage/members/invites').set(owner.h).send({ email, role: 'STAFF' }).expect(201);
    await invite('lan@example.com');
    expect(last().subject).toBe('[Mini App Portal] 邀请您加入店铺 Luna Spa');
    await invite('moi@example.com');
    expect(last().subject).toBe('[Mini App Portal] Invitation to join Luna Spa');
  });

  it('thư báo đơn theo chủ đầu tiên của đúng cửa hàng, không theo chủ thêm sau hay cửa hàng khác', async () => {
    const open = async (name: string, email: string) => {
      const s = await registerShop(http, name, email);
      await publishDraft(http, s.appId, s.h);
      const settings = { enabled: true, smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: 'shop@example.com', smtpPassword: 'abcd efgh ijkl mnop', recipients: [`nhan-${email}`], onNewOrder: true, onPaid: true, password: s.password };
      await http.put('/v1/manage/alerts').set(s.h).send(settings).expect(200);
      const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Trà sen', data: { price: 100000 } }).expect(201)).body;
      await http
        .post('/v1/public/orders')
        .query({ merchantId: s.merchantId })
        .send({ clientRef: randomUUID(), items: [{ productId: p.id, quantity: 1 }], customer: { name: 'An', phone: '0912345678', address: '12 Lê Lợi, Quận 1' }, expectedTotal: 100000, paymentMethod: 'cod' })
        .expect(201);
      return s;
    };
    const a = await open('A', 'a@example.com');
    const b = await open('B', 'b@example.com');
    await setLocale(a, 'en').expect(200);
    await setLocale(b, 'zh-CN').expect(200);
    await addMember(a.merchantId, b.userId, 'OWNER');
    await adminSql(`UPDATE merchant_members SET created_at = now() + interval '1 day' WHERE merchant_id = $1 AND user_id = $2`, [a.merchantId, b.userId]);
    mailer.sent.length = 0;
    await app.get(AlertsService).dispatchDue();
    const to = (email: string) => mailer.sent.find((m) => m.message.to[0] === `nhan-${email}`)!.message;
    expect(to('a@example.com').subject).toMatch(/^\[A\] New order [\w-]+: 100,000đ$/);
    expect(to('a@example.com').text).toContain('- 1 × Trà sen');
    expect(to('b@example.com').subject).toMatch(/^\[B\] 新订单 [\w-]+：100,000đ$/);

    mailer.sent.length = 0;
    await http.post('/v1/manage/alerts/test').set(a.h).send({}).expect((r) => expect(r.status).toBeLessThan(300));
    expect(last().subject).toBe('Test email from Mini App Portal');
  });
});
