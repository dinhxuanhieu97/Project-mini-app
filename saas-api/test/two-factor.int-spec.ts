import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { totpNow } from '../src/auth/totp';
import { TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop } from './helpers';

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
    const r = await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ code: totpNow(setup.body.secret, sec()) }).expect(200);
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

  it('bật 2FA: mã sai bị từ chối, đăng xuất phiên khác, gửi thư báo', async () => {
    const s = await registerShop(http);
    const other = (await login(s).expect(200)).body;
    const setup = await http.post('/v1/auth/2fa/setup').set(auth(s)).expect(200);
    const bad = await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ code: '000000' }).expect(400);
    expect(bad.body.code).toBe('INVALID_OTP');
    const r = await http.post('/v1/auth/2fa/enable').set(auth(s)).send({ code: totpNow(setup.body.secret, sec()) }).expect(200);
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
