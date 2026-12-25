import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AccountService } from '../src/auth/account.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_DB_ADMIN_URL, TEST_PLATFORM_SMTP, TestClock, createTestApp, registerShop as reg, resetDb } from './helpers';
import { Client } from 'pg';

/** T2: quên/đặt lại mật khẩu và xác minh email bằng SMTP của nền tảng (S10). */
describe('Tài khoản: đặt lại mật khẩu, xác minh email', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();
  const PW = 'mat-khau-du-dai-1';
  const NEW_PW = 'mat-khau-moi-rat-dai-2';

  beforeAll(async () => {
    app = await createTestApp({ clock, mailer, platformSmtp: true, limits: { mailPerEmail: 3, mailPerIp: 5 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
    clock.advance(2 * 3600_000); // bộ đếm thư theo giờ bắt đầu trống
  });

  const linkToken = (text: string, path: string) => {
    const m = text.match(new RegExp(`http://portal\\.test${path}\\?token=([A-Za-z0-9_-]+)`));
    if (!m) throw new Error(`không thấy liên kết ${path} trong thư:\n${text}`);
    return m[1]!;
  };
  /** Thư quên mật khẩu gửi nền (S89): chờ gửi xong rồi mới đọc. */
  const mailDone = () => app.get(AccountService).idle();
  const lastMail = () => mailer.sent.at(-1)!;
  const registerShop = (h: typeof http, shop: string, email: string) => reg(h, shop, email, undefined, { verified: false });
  async function adminQuery(sql: string, params: unknown[] = []) {
    const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await c.connect();
    try {
      return (await c.query(sql, params)).rows;
    } finally {
      await c.end();
    }
  }

  describe('Xác minh email', () => {
    it('đăng ký gửi thư xác minh qua SMTP nền tảng; mở liên kết thì /me báo đã xác minh; dùng lại liên kết bị từ chối', async () => {
      const s = await registerShop(http, 'Luna', 'l@example.com');
      expect(mailer.sent).toHaveLength(1);
      expect(lastMail().config).toEqual(TEST_PLATFORM_SMTP);
      expect(lastMail().message.to).toEqual(['l@example.com']);
      expect(lastMail().message.subject).toMatch(/Xác minh email/);
      const me = await http.get('/v1/auth/me').set({ authorization: `Bearer ${s.accessToken}` }).expect(200);
      expect(me.body.user.emailVerified).toBe(false);

      const token = linkToken(lastMail().message.text, '/verify-email');
      const r = await http.post('/v1/auth/email/verify').set({ authorization: `Bearer ${s.accessToken}` }).send({ token }).expect(200);
      expect(r.body).toEqual({ email: 'l@example.com', verified: true });
      const me2 = await http.get('/v1/auth/me').set({ authorization: `Bearer ${s.accessToken}` }).expect(200);
      expect(me2.body.user.emailVerified).toBe(true);
      const again = await http.post('/v1/auth/email/verify').set({ authorization: `Bearer ${s.accessToken}` }).send({ token }).expect(400);
      expect(again.body.code).toBe('INVALID_TOKEN');
    });

    it('mở thư khi chưa đăng nhập: phải nhập đúng mật khẩu; liên kết vẫn dùng được cho tới khi xong', async () => {
      const s = await registerShop(http, 'Luna', 'l@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      const verify = (extra: object = {}) => http.post('/v1/auth/email/verify').send({ token, ...extra });
      const verified = async () => (await http.get('/v1/auth/me').set({ authorization: `Bearer ${s.accessToken}` }).expect(200)).body.user.emailVerified;
      expect((await verify().expect(200)).body).toEqual({ email: 'l@example.com', verified: false, needs: 'password' });
      expect((await verify({ password: 'sai-mat-khau-1' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
      expect(await verified()).toBe(false);
      expect((await verify({ password: s.password }).expect(200)).body).toEqual({ email: 'l@example.com', verified: true });
      expect(await verified()).toBe(true);
    });

    it('đang đăng nhập tài khoản khác thì không xác minh hộ được; phiên hết hạn trả 401 để Portal làm mới', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      const other = await registerShop(http, 'Mai', 'm@example.com');
      const r = await http.post('/v1/auth/email/verify').set({ authorization: `Bearer ${other.accessToken}` }).send({ token }).expect(200);
      expect(r.body).toMatchObject({ verified: false, needs: 'password' });
      await http.post('/v1/auth/email/verify').set({ authorization: 'Bearer hong' }).send({ token }).expect(401);
    });

    it('người khác đăng ký hộ email: chủ hộp thư bấm liên kết không hợp thức hóa tài khoản đó, đặt lại mật khẩu thì lấy lại được', async () => {
      const squatter = await registerShop(http, 'Kẻ lạ', 'nan-nhan@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      expect((await http.post('/v1/auth/email/verify').send({ token }).expect(200)).body.verified).toBe(false);
      expect((await adminQuery('SELECT email_verified_at FROM users WHERE id = $1', [squatter.userId]))[0].email_verified_at).toBeNull();
      await http.post('/v1/auth/password/forgot').send({ email: 'nan-nhan@example.com' }).expect(202);
      await mailDone();
      await http.post('/v1/auth/password/reset').send({ token: linkToken(lastMail().message.text, '/reset-password'), password: 'mat-khau-cua-toi-1' }).expect(200);
      await http.get('/v1/auth/me').set({ authorization: `Bearer ${squatter.accessToken}` }).expect(401);
      await http.post('/v1/auth/login').send({ email: 'nan-nhan@example.com', password: squatter.password }).expect(401);
    });

    it('tài khoản chưa có mật khẩu: mời đăng nhập', async () => {
      const s = await registerShop(http, 'Luna', 'l@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      await adminQuery('UPDATE users SET password_hash = NULL WHERE id = $1', [s.userId]);
      expect((await http.post('/v1/auth/email/verify').send({ token, password: s.password }).expect(200)).body).toEqual({ email: 'l@example.com', verified: false, needs: 'login' });
    });

    it('mã chỉ lưu dạng băm', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      const rows = await adminQuery('SELECT token_hash FROM account_tokens');
      expect(rows).toHaveLength(1);
      expect(rows[0].token_hash).not.toContain(token);
    });

    it('gửi lại: mã cũ hết hiệu lực; đã xác minh thì không gửi nữa; cần đăng nhập', async () => {
      const s = await registerShop(http, 'Luna', 'l@example.com');
      const old = linkToken(lastMail().message.text, '/verify-email');
      await http.post('/v1/auth/email/resend').expect(401);
      const r = await http.post('/v1/auth/email/resend').set({ authorization: `Bearer ${s.accessToken}` }).expect(200);
      expect(r.body).toEqual({ verified: false, sent: true });
      expect(mailer.sent).toHaveLength(2);
      await http.post('/v1/auth/email/verify').send({ token: old }).expect(400);
      await http.post('/v1/auth/email/verify').set({ authorization: `Bearer ${s.accessToken}` }).send({ token: linkToken(lastMail().message.text, '/verify-email') }).expect(200);
      const done = await http.post('/v1/auth/email/resend').set({ authorization: `Bearer ${s.accessToken}` }).expect(200);
      expect(done.body).toEqual({ verified: true });
      expect(mailer.sent).toHaveLength(2);
    });

    it('hết hạn sau 3 ngày', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      clock.advance(73 * 3600_000);
      await http.post('/v1/auth/email/verify').send({ token }).expect(400);
    });

    it('email đã đổi sau khi gửi thì mã cũ không xác minh được email mới', async () => {
      const s = await registerShop(http, 'Luna', 'l@example.com');
      const token = linkToken(lastMail().message.text, '/verify-email');
      await adminQuery("UPDATE users SET email = 'moi@example.com' WHERE id = $1", [s.userId]);
      await http.post('/v1/auth/email/verify').send({ token }).expect(400);
    });

    it('gửi thư lỗi khi đăng ký thì đăng ký vẫn thành công', async () => {
      mailer.failWith = 'SMTP hỏng';
      await registerShop(http, 'Luna', 'l@example.com');
      expect(mailer.sent).toHaveLength(0);
    });

    it('liên kết rác → 400, không lỗi 500', async () => {
      for (const token of ['', 'abc', 'x'.repeat(43), '../../etc', 123]) {
        const r = await http.post('/v1/auth/email/verify').send({ token });
        expect(r.status).toBe(400);
      }
    });
  });

  describe('Quên mật khẩu', () => {
    it('gửi liên kết; đặt mật khẩu mới: mật khẩu cũ hết dùng, mọi phiên cũ bị thu hồi, email coi như đã xác minh, có thư báo đã đổi', async () => {
      const s = await registerShop(http, 'Luna', 'l@example.com');
      await http.post('/v1/auth/password/forgot').send({ email: ' L@Example.com ' }).expect(202);
      await mailDone();
      expect(lastMail().message.subject).toMatch(/Đặt lại mật khẩu/);
      expect(lastMail().message.text).toMatch(/30 phút/);
      const token = linkToken(lastMail().message.text, '/reset-password');

      await http.post('/v1/auth/password/reset').send({ token, password: NEW_PW }).expect(200);
      expect(lastMail().message.subject).toMatch(/đã được đổi/);
      await http.get('/v1/auth/me').set({ authorization: `Bearer ${s.accessToken}` }).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: PW }).expect(401);
      const login = await http.post('/v1/auth/login').send({ email: 'l@example.com', password: NEW_PW }).expect(200);
      const me = await http.get('/v1/auth/me').set({ authorization: `Bearer ${login.body.accessToken}` }).expect(200);
      expect(me.body.user.emailVerified).toBe(true);
      // Dùng lại liên kết bị từ chối.
      const again = await http.post('/v1/auth/password/reset').send({ token, password: 'mat-khau-khac-3333' }).expect(400);
      expect(again.body.code).toBe('INVALID_TOKEN');
    });

    it('email không có tài khoản: trả giống hệt, không gửi thư', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      mailer.sent.length = 0;
      const a = await http.post('/v1/auth/password/forgot').send({ email: 'khong-co@example.com' }).expect(202);
      const b = await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      expect(a.body).toEqual(b.body);
      expect(mailer.sent.map((m) => m.message.to[0])).toEqual(['l@example.com']);
    });

    it('liên kết hết hạn sau 30 phút; yêu cầu liên kết mới thì liên kết cũ hết dùng', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      const first = linkToken(lastMail().message.text, '/reset-password');
      clock.advance(31 * 60_000);
      await http.post('/v1/auth/password/reset').send({ token: first, password: NEW_PW }).expect(400);
      await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      const second = linkToken(lastMail().message.text, '/reset-password');
      await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      const third = linkToken(lastMail().message.text, '/reset-password');
      await http.post('/v1/auth/password/reset').send({ token: second, password: NEW_PW }).expect(400);
      await http.post('/v1/auth/password/reset').send({ token: third, password: NEW_PW }).expect(200);
    });

    it('mã xác minh email không dùng để đặt lại mật khẩu được', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      const verify = linkToken(lastMail().message.text, '/verify-email');
      await http.post('/v1/auth/password/reset').send({ token: verify, password: NEW_PW }).expect(400);
    });

    it('mật khẩu mới quá ngắn → 400, liên kết vẫn còn dùng được', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      const token = linkToken(lastMail().message.text, '/reset-password');
      await http.post('/v1/auth/password/reset').send({ token, password: '123' }).expect(400);
      await http.post('/v1/auth/password/reset').send({ token, password: NEW_PW }).expect(200);
    });

    it('đặt lại mật khẩu mở khóa tài khoản đang bị khóa do nhập sai', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      for (let i = 0; i < 20; i++) {
        await http.post('/v1/auth/login').set('x-forwarded-for', `203.0.113.${i}`).send({ email: 'l@example.com', password: 'sai-mat-khau' }).expect(401);
      }
      await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      await http.post('/v1/auth/password/reset').send({ token: linkToken(lastMail().message.text, '/reset-password'), password: NEW_PW }).expect(200);
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: NEW_PW }).expect(200);
    });

    it('giới hạn thư: tối đa 3 thư mỗi email mỗi giờ (kể cả email không có tài khoản)', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      for (let i = 0; i < 2; i++) await http.post('/v1/auth/password/forgot').set('x-forwarded-for', `198.51.100.${i}`).send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      // Thư xác minh lúc đăng ký không tính vào giới hạn yêu cầu.
      await http.post('/v1/auth/password/forgot').set('x-forwarded-for', '198.51.100.3').send({ email: 'l@example.com' }).expect(202);
      await mailDone();
      const r = await http.post('/v1/auth/password/forgot').set('x-forwarded-for', '198.51.100.4').send({ email: 'l@example.com' }).expect(429);
      expect(r.body.message).toMatch(/thư rác/);
      for (let i = 0; i < 3; i++) await http.post('/v1/auth/password/forgot').set('x-forwarded-for', '198.51.100.5').send({ email: 'khong-co@example.com' }).expect(202);
      await mailDone();
      await http.post('/v1/auth/password/forgot').set('x-forwarded-for', '198.51.100.6').send({ email: 'khong-co@example.com' }).expect(429);
    });

    it('giới hạn thư theo IP: một IP không rải được thư tới nhiều email', async () => {
      for (let i = 0; i < 5; i++) await http.post('/v1/auth/password/forgot').set('x-forwarded-for', '198.51.100.50').send({ email: `n${i}@example.com` }).expect(202);
      await mailDone();
      await http.post('/v1/auth/password/forgot').set('x-forwarded-for', '198.51.100.50').send({ email: 'n9@example.com' }).expect(429);
    });

    it('S89: gửi thư lỗi thì email có tài khoản và không có tài khoản vẫn trả giống nhau', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      mailer.failWith = 'SMTP hỏng';
      const a = await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' });
      const b = await http.post('/v1/auth/password/forgot').send({ email: 'khong-co@example.com' });
      expect([a.status, a.body]).toEqual([202, { ok: true }]);
      expect([b.status, b.body]).toEqual([a.status, a.body]);
      await mailDone();
      expect(mailer.sent.filter((m) => /Đặt lại/.test(m.message.subject))).toHaveLength(0);
    });

    it('S89: trả lời ngay, không chờ máy chủ thư nên thời gian không lộ email có tài khoản', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const send = jest.spyOn(mailer, 'send').mockImplementation(() => gate);
      try {
        const r = await Promise.race([
          http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).then((x) => x.status),
          new Promise((r) => setTimeout(() => r('còn chờ máy chủ thư'), 2000)),
        ]);
        expect(r).toBe(202);
      } finally {
        release();
        await mailDone();
        send.mockRestore();
      }
    });
  });
});

describe('Tài khoản khi chưa cấu hình SMTP nền tảng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const mailer = new CapturingMailSender();

  beforeAll(async () => {
    app = await createTestApp({ mailer });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  it('đăng ký vẫn được, không gửi thư; quên mật khẩu báo 503 rõ ràng', async () => {
    await reg(http, 'Luna', 'l@example.com');
    expect(mailer.sent).toHaveLength(0);
    const r = await http.post('/v1/auth/password/forgot').send({ email: 'l@example.com' }).expect(503);
    expect(r.body.code).toBe('MAIL_UNAVAILABLE');
  });
});
