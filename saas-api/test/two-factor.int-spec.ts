import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AccountService } from '../src/auth/account.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { totpNow } from '../src/auth/totp';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, TestClock, addMember, adminSql, appRoleClient, createTestApp, registerShop, resetDb, verifyEmail, type Shop } from './helpers';

const PROFILE = { intro: 'Spa chăm sóc da.', phone: '1900 1234', hours: '9:00–20:00' };

/** T5 (S15): xác thực 2 lớp TOTP, bắt buộc với OWNER khi thay đổi dữ liệu shop. */
describe('Xác thực 2 lớp', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();
  const sec = () => Math.floor(clock.now().getTime() / 1000);
  /** Sang bước 30 giây kế tiếp để có mã mới (mã cũ không dùng lại được). */
  const nextStep = () => clock.advance(30_000);

  beforeAll(async () => {
    app = await createTestApp({ clock, mailer, platformSmtp: true, limits: { loginFailsPerIpEmail: 5 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    clock.advance(3600_000); // bộ đếm đăng nhập sai bắt đầu trống
  });

  const auth = (s: Shop) => ({ authorization: s.h.authorization });

  /** Bật 2FA cho chủ shop; trả bí mật và mã dự phòng. */
  async function enable(s: Shop) {
    const setup = await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(200);
    expect(setup.body.otpauthUri).toContain(`secret=${setup.body.secret}`);
    const r = await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ password: s.password, code: totpNow(setup.body.secret, sec()) }).expect(200);
    return { secret: setup.body.secret as string, codes: r.body.recoveryCodes as string[] };
  }

  const login = (s: Shop, otp?: string) => http.post('/v1/auth/login').send({ email: s.email, password: s.password, ...(otp !== undefined ? { otp } : {}) });

  it('2FA là tùy chọn: OWNER chưa bật vẫn ghi được; bật xong vẫn ghi được', async () => {
    const s = await registerShop(http);
    await http.put('/v1/manage/profile').set(s.h).send(PROFILE).expect(200);
    expect((await http.get('/v1/auth/me').set(auth(s)).expect(200)).body.user.twoFactorEnabled).toBe(false);

    await enable(s);
    expect((await http.get('/v1/auth/me').set(auth(s)).expect(200)).body.user.twoFactorEnabled).toBe(true);
    await http.put('/v1/manage/profile').set(s.h).send(PROFILE).expect(200);
  });

  it('ADMIN chưa bật 2FA ghi được', async () => {
    const owner = await registerShop(http);
    const staff = await registerShop(http, 'Shop riêng');
    await addMember(owner.merchantId, staff.userId, 'ADMIN');
    await http.put('/v1/manage/profile').set({ ...auth(staff), 'x-merchant-id': owner.merchantId }).send(PROFILE).expect(200);
  });

  it('S539: bật 2FA cần mật khẩu; thiếu hoặc sai thì chưa bật, sai nhiều lần thì khóa như đăng nhập', async () => {
    const s = await registerShop(http);
    const { secret } = (await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(200)).body;
    const send = (body: object) => http.post('/v1/auth/2fa/enable').set(auth(s)).send({ code: totpNow(secret, sec()), ...body });
    expect((await send({}).expect(400)).body.issues[0].path).toEqual(['password']);
    // Quét nhầm mã không tính là nhập sai mật khẩu.
    for (let i = 0; i < 6; i++) expect((await send({ password: s.password, code: '000000' })).body.code).toBe('INVALID_OTP');
    for (let i = 0; i < 20; i++) expect((await send({ password: 'sai-mat-khau' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
    expect((await send({ password: s.password })).body.code).toBe('WRONG_PASSWORD');
    expect((await http.get('/v1/auth/me').set(auth(s)).expect(200)).body.user.twoFactorEnabled).toBe(false);
  });

  it('S539: tài khoản chưa có mật khẩu được nhắc đặt mật khẩu trước khi quét mã', async () => {
    const s = await registerShop(http);
    await adminSql('UPDATE users SET password_hash = NULL WHERE id = $1', [s.userId]);
    expect((await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(400)).body.code).toBe('PASSWORD_NOT_SET');
  });

  it('bật 2FA: mã sai bị từ chối, đăng xuất phiên khác, gửi thư báo', async () => {
    const s = await registerShop(http);
    const other = (await login(s).expect(200)).body;
    const setup = await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(200);
    const bad = await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ password: s.password, code: '000000' }).expect(400);
    expect(bad.body.code).toBe('INVALID_OTP');
    const r = await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ password: s.password, code: totpNow(setup.body.secret, sec()) }).expect(200);
    expect(r.body.recoveryCodes).toHaveLength(8);
    // Phiên đăng nhập khác bị thu hồi; phiên đang bật vẫn dùng được.
    await http.post('/v1/auth/refresh').send({ refreshToken: other.refreshToken }).expect(401);
    await http.get('/v1/auth/me').set(auth(s)).expect(200);
    expect(mailer.sent.some((m) => m.message.subject.includes('Đã bật xác thực 2 lớp'))).toBe(true);
    await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(409);
  });

  it('đăng nhập: thiếu mã → OTP_REQUIRED; mã đúng vào được; dùng lại mã cũ bị từ chối', async () => {
    const s = await registerShop(http);
    const { secret } = await enable(s);
    nextStep();
    expect((await login(s).expect(401)).body.code).toBe('OTP_REQUIRED');
    expect((await login(s, '').expect(401)).body.code).toBe('OTP_REQUIRED');
    const code = totpNow(secret, sec());
    const ok = await login(s, code).expect(200);
    expect(ok.body.accessToken).toBeTruthy();
    expect((await login(s, code).expect(401)).body.code).toBe('INVALID_OTP');
  });

  it('mã sai tính như sai mật khẩu: 5 lần cùng IP + email thì bị chặn', async () => {
    const s = await registerShop(http);
    const { secret } = await enable(s);
    nextStep();
    for (let i = 0; i < 5; i++) expect((await login(s, '000000').expect(401)).body.code).toBe('INVALID_OTP');
    await login(s, totpNow(secret, sec())).expect(429);
  });

  it('mã dự phòng dùng được một lần, không phân biệt hoa thường', async () => {
    const s = await registerShop(http);
    const { codes } = await enable(s);
    await login(s, codes[0]!.toUpperCase()).expect(200);
    expect((await login(s, codes[0]!).expect(401)).body.code).toBe('INVALID_OTP');
    await login(s, codes[1]!).expect(200);
  });

  it('tạo lại mã dự phòng cần mật khẩu + mã; bộ cũ hết hiệu lực', async () => {
    const s = await registerShop(http);
    const { secret, codes } = await enable(s);
    nextStep();
    const wrongPw = await http.post('/v1/auth/2fa/recovery-codes').set(auth(s)).send({ password: 'sai-mat-khau-roi', code: totpNow(secret, sec()) }).expect(400);
    expect(wrongPw.body.code).toBe('WRONG_PASSWORD');
    const r = await http.post('/v1/auth/2fa/recovery-codes').set(auth(s)).send({ password: s.password, code: totpNow(secret, sec()) }).expect(200);
    expect(r.body.recoveryCodes).toHaveLength(8);
    expect((await login(s, codes[2]!).expect(401)).body.code).toBe('INVALID_OTP');
    await login(s, r.body.recoveryCodes[0]).expect(200);
  });

  it.each(['disable', 'recovery-codes'])('2fa/%s: mã sai tính như đăng nhập sai, hết lượt thì chặn cả mã đúng', async (action) => {
    const s = await registerShop(http);
    const { secret } = await enable(s);
    nextStep();
    let headers = auth(s);
    const call = (code: string) => http.post(`/v1/auth/2fa/${action}`).set(headers).send({ password: s.password, code });
    const right = totpNow(secret, sec());
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await call(wrong).expect(400)).body.code).toBe('INVALID_OTP');
    expect((await call(right).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
    await login(s, right).expect(429); // chung bộ đếm với đăng nhập
    clock.advance(16 * 60_000); // hết 15 phút chờ; access token cũng hết hạn nên đăng nhập lại
    headers = { authorization: `Bearer ${(await login(s, totpNow(secret, sec())).expect(200)).body.accessToken}` };
    nextStep();
    await call(totpNow(secret, sec())).expect(200);
  });

  it('dò mã từ nhiều IP: xen mật khẩu đúng không xóa được số lần sai, đủ 20 lần thì khóa tài khoản', async () => {
    const s = await registerShop(http);
    const { secret } = await enable(s);
    nextStep();
    const right = totpNow(secret, sec());
    const wrong = right === '000000' ? '111111' : '000000';
    const call = (ip: string, code: string) => http.post('/v1/auth/2fa/disable').set({ ...auth(s), 'x-forwarded-for': ip }).send({ password: s.password, code });
    for (let i = 0; i < 20; i++) {
      await call(`203.0.113.${i + 1}`, wrong).expect(400);
      // Thao tác khác chỉ hỏi mật khẩu: mật khẩu đúng không được đặt lại bộ đếm khi tài khoản có 2FA.
      if (i % 5 === 0) await http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: '0000011111', accountName: 'X', password: s.password }).expect(200);
    }
    expect((await call('203.0.113.99', right).expect(400)).body.code).toBe('WRONG_PASSWORD');
    await http.get('/v1/auth/me').set(auth(s)).expect(200); // phiên không bị coi là hết hạn
  });

  it('tắt 2FA cần mật khẩu + mã; tắt xong đăng nhập không cần mã, vẫn ghi được', async () => {
    const s = await registerShop(http);
    const { secret } = await enable(s);
    nextStep();
    await http.post('/v1/auth/2fa/disable').set(auth(s)).send({ password: s.password, code: '123456' }).expect(400);
    nextStep();
    await http.post('/v1/auth/2fa/disable').set(auth(s)).send({ password: s.password, code: totpNow(secret, sec()) }).expect(200);
    await login(s).expect(200);
    await http.put('/v1/manage/profile').set(s.h).send(PROFILE).expect(200);
    expect(mailer.sent.some((m) => m.message.subject.includes('Đã tắt xác thực 2 lớp'))).toBe(true);
  });

  describe('email chưa xác minh (S211)', () => {
    const NEW_PW = 'mat-khau-moi-rat-dai-2';
    const unverified = () => registerShop(http, 'Luna', undefined, undefined, { verified: false });
    async function resetPassword(email: string) {
      await http.post('/v1/auth/password/forgot').send({ email }).expect(202);
      await app.get(AccountService).idle();
      const token = mailer.sent.at(-1)!.message.text.match(/reset-password\?token=([\w-]+)/)![1]!;
      await http.post('/v1/auth/password/reset').send({ token, password: NEW_PW }).expect(200);
    }
    async function asAdmin(sql: string, params: unknown[]) {
      const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
      await c.connect();
      try {
        return (await c.query(sql, params)).rows;
      } finally {
        await c.end();
      }
    }

    it('không thiết lập, không bật được 2FA; xác minh xong thì bật được', async () => {
      const s = await unverified();
      const r = await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(403);
      expect(r.body.code).toBe('EMAIL_NOT_VERIFIED');
      await verifyEmail(s.userId);
      const setup = await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(200);
      // Đã lấy QR từ trước khi có quy tắc này thì bước bật vẫn bị chặn.
      await asAdmin('UPDATE users SET email_verified_at = NULL WHERE id = $1', [s.userId]);
      const code = totpNow(setup.body.secret, sec());
      expect((await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ password: s.password, code }).expect(403)).body.code).toBe('EMAIL_NOT_VERIFIED');
      await verifyEmail(s.userId);
      await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ password: s.password, code }).expect(200);
    });

    it('tài khoản cũ bật 2FA khi chưa xác minh: chủ hộp thư đặt lại mật khẩu thì 2FA được gỡ và vào được', async () => {
      const s = await registerShop(http);
      const { codes } = await enable(s);
      await asAdmin('UPDATE users SET email_verified_at = NULL WHERE id = $1', [s.userId]);
      await resetPassword(s.email);
      const ok = await http.post('/v1/auth/login').send({ email: s.email, password: NEW_PW }).expect(200);
      const me = await http.get('/v1/auth/me').set({ authorization: `Bearer ${ok.body.accessToken}` }).expect(200);
      expect(me.body.user).toMatchObject({ emailVerified: true, twoFactorEnabled: false });
      expect(codes).toHaveLength(8);
      expect(await asAdmin('SELECT 1 FROM recovery_codes WHERE user_id = $1', [s.userId])).toHaveLength(0);
      expect((await asAdmin('SELECT action FROM security_events WHERE user_id = $1 ORDER BY created_at', [s.userId])).map((x) => x.action)).toEqual(['totp_enabled', 'totp_disabled']);
    });

    it('tài khoản đã xác minh: đặt lại mật khẩu vẫn giữ 2FA', async () => {
      const s = await registerShop(http);
      await enable(s);
      await resetPassword(s.email);
      expect((await http.post('/v1/auth/login').send({ email: s.email, password: NEW_PW }).expect(401)).body.code).toBe('OTP_REQUIRED');
    });
  });

  it('bí mật lưu đã mã hóa; mã dự phòng chỉ lưu băm; ghi nhật ký', async () => {
    const s = await registerShop(http);
    const { secret, codes } = await enable(s);
    const c = await appRoleClient();
    try {
      const u = (await c.query('SELECT totp_secret_enc FROM users WHERE id = $1', [s.userId])).rows[0];
      expect(u.totp_secret_enc).toMatch(/^v1\./);
      expect(u.totp_secret_enc).not.toContain(secret);
      const hashes = (await c.query('SELECT code_hash FROM recovery_codes WHERE user_id = $1', [s.userId])).rows.map((r) => r.code_hash);
      expect(hashes).toHaveLength(8);
      expect(hashes).not.toContain(codes[0]);
      // RLS: không đặt ngữ cảnh thì không đọc được nhật ký của ai.
      expect((await c.query('SELECT * FROM security_events')).rowCount).toBe(0);
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.user_id', $1, true)`, [s.userId]);
      expect((await c.query('SELECT action FROM security_events')).rows.map((r) => r.action)).toEqual(['totp_enabled']);
      await expect(c.query('DELETE FROM security_events')).rejects.toThrow(/permission denied/);
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
  });
});
