import { enableFeature } from './feature-fixture';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { operator, enableOtp } from './platform-fixture';
import { setPlatformAdmin } from '../scripts/platform-admin';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { AccountService } from '../src/auth/account.service';
import { TEST_DB_ADMIN_URL, addMember, publishDraft, platformTransfer, waitForLocked } from './helpers';
import request from 'supertest';
import { adminSql, appRoleClient, createTestApp, registerShop, resetDb } from './helpers';

describe('S511 A2 — người dùng và cửa hàng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const mailer = new CapturingMailSender();
  const root = '/v1/platform/';
  const reason = 'Kiểm tra hỗ trợ';
  const token = () => mailer.sent.at(-1)!.message.text.match(/token=([A-Za-z0-9_-]+)/)![1];
  beforeAll(async () => {
    app = await createTestApp({ platformSmtp: true, mailer, limits: { mailPerEmail: 3, mailPerIp: 1 } });
    http = request(app.getHttpServer());
  }, 30000);
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
  });

  it('S510: saas_app không tự đổi hoặc chọn gói lúc đăng ký', async () => {
    const s = await registerShop(http);
    await adminSql("INSERT INTO plans(key,name,limits) VALUES ('test511','A2','{}') ON CONFLICT DO NOTHING");
    const c = await appRoleClient();
    try {
      await expect(
        c.query("UPDATE users SET plan_key='test511' WHERE id=$1 RETURNING plan_key", [s.userId]),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(
        c.query("INSERT INTO users(id,email,name,plan_key) VALUES(gen_random_uuid(),'a@example.com','A','test511')"),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await c.end();
      await adminSql("UPDATE users SET plan_key='free' WHERE plan_key='test511'");
      await adminSql("DELETE FROM plans WHERE key='test511'");
    }
  });
  it('khóa sau xác thực, không mở qua reset, refresh hay lời mời, mở khóa không hồi sinh phiên', async () => {
    const a = await operator(http);
    const s = await registerShop(http);
    const owner = await registerShop(http);
    const codes = await enableOtp(http, s);
    await enableFeature(owner, 'members');
    await http.post('/v1/manage/members/invites').set(owner.h).send({ email: s.email, role: 'STAFF' }).expect(201);
    const invite = token();
    const post = (action: string, body: object) =>
      http
        .post(root + 'users/' + s.userId + '/' + action)
        .set(a.h)
        .send(body);
    const confirm = { password: a.password, reason };
    await post('lock', { reason }).expect(400);
    await post('lock', confirm).expect(200);
    expect((await post('lock', confirm).expect(409)).body.code).toBe('ALREADY_IN_STATE');
    const login = (otp?: string, password = s.password) =>
      http.post('/v1/auth/login').send({ email: s.email, password, otp });
    expect((await login(undefined, s.password + 'x').expect(401)).body.code).toBe('INVALID_CREDENTIALS');
    expect((await login().expect(401)).body.code).toBe('OTP_REQUIRED');
    expect((await login('ffff-ffff').expect(401)).body.code).toBe('INVALID_OTP');
    expect((await login(codes.shift()).expect(403)).body.code).toBe('ACCOUNT_DISABLED');
    await http.post('/v1/auth/invites/accept').set(s.h).send({ token: invite }).expect(401);
    await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    await http.post('/v1/auth/password/forgot').send({ email: s.email }).expect(202);
    await app.get(AccountService).idle();
    await http.post('/v1/auth/password/reset').send({ token: token(), password: s.password }).expect(200);
    await login(codes.shift()).expect(403);
    await expect(setPlatformAdmin(TEST_DB_ADMIN_URL, s.email, true, 'ADMIN')).rejects.toThrow();
    await post('unlock', { reason }).expect(200);
    await http.get('/v1/auth/me').set(s.h).expect(401);
    await login(codes.shift()).expect(200);
    expect(
      (
        await adminSql('SELECT action FROM platform_audit_log WHERE actor_id=$1 AND target_id=$2 ORDER BY created_at', [
          a.userId,
          s.userId,
        ])
      ).rows.map((r) => r.action),
    ).toEqual(['user.lock', 'user.unlock']);
  });

  it('khóa và đăng nhập phải chờ cùng dòng, không lọt phiên', async () => {
    const a = await operator(http);
    const s = await registerShop(http);
    const c = await appRoleClient();
    await c.query('BEGIN');
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [s.userId]);
    const pending = Promise.all([
      http
        .post(root + 'users/' + s.userId + '/lock')
        .set(a.h)
        .send({ reason, password: a.password }),
      http.post('/v1/auth/login').send({ email: s.email, password: s.password }),
    ]);
    try {
      await waitForLocked(2);
    } finally {
      await c.query('ROLLBACK');
      await c.end();
    }
    const [lock, login] = await pending;
    expect(lock.status).toBe(200);
    expect([200, 403]).toContain(login.status);
    expect(
      (await adminSql('SELECT id FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL', [s.userId])).rows,
    ).toEqual([]);
  }, 20000);

  it('thêm vào đội và khóa song song chỉ thành công một lệnh, bảo vệ cả chính mình', async () => {
    const a = await operator(http, 'SUPER');
    const s = await registerShop(http);
    const lock = (id: string) =>
      http
        .post(root + 'users/' + id + '/lock')
        .set(a.h)
        .send({ reason, password: a.password });
    expect((await lock(a.userId).expect(409)).body.code).toBe('STAFF_PROTECTED');
    const [l, r] = await Promise.all([
      lock(s.userId),
      http
        .post(root + 'staff')
        .set(a.h)
        .send({ email: s.email, password: a.password, reason, otp: a.codes.shift() }),
    ]);
    expect([
      [200, 422],
      [409, 201],
    ]).toContainEqual([l.status, r.status]);
    expect(
      (await adminSql('SELECT 1 FROM users u JOIN platform_admins a ON a.user_id=u.id WHERE disabled_at IS NOT NULL'))
        .rows,
    ).toEqual([]);
  });

  it('không ghi trực tiếp các cột bảo vệ, người bị khóa không còn quyền dù phiên chưa thu', async () => {
    const s = await operator(http);
    const c = await appRoleClient();
    try {
      for (const col of ['disabled_at', 'disabled_reason', 'disabled_by']) {
        await expect(c.query('UPDATE users SET ' + col + '=NULL')).rejects.toMatchObject({ code: '42501' });
        await expect(c.query('INSERT INTO users(' + col + ') VALUES(NULL)')).rejects.toMatchObject({ code: '42501' });
      }
      await adminSql('UPDATE users SET disabled_at=now() WHERE id=$1', [s.userId]);
      await c.query("SELECT set_config('app.user_id',$1,false),set_config('app.platform','on',false)", [s.userId]);
      expect((await c.query("SELECT platform_can('customers.read') AS ok")).rows[0].ok).toBe(false);
      await http
        .get(root + 'me')
        .set(s.h)
        .expect(401);
      await http.get('/v1/auth/me').set(s.portal).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    } finally {
      await c.end();
    }
  });

  it('hỗ trợ gửi đúng ngôn ngữ, không lộ mã, dùng chung hạn email nhưng không tính IP', async () => {
    const a = await operator(http);
    const s = await registerShop(http, 'A', undefined, undefined, { verified: false });
    await adminSql("UPDATE users SET locale='en' WHERE id=$1", [s.userId]);
    const send = (action: string) =>
      http
        .post(root + 'users/' + s.userId + '/' + action)
        .set(a.h)
        .set('x-locale', 'zh-CN')
        .send({ reason });
    for (const act of ['resend-verification', 'send-password-reset', 'resend-verification']) {
      expect((await send(act).expect(200)).body).toEqual({ ok: true });
      expect(mailer.sent.at(-1)!.message.subject).toMatch(/verify|reset|password|email/i);
    }
    await send('send-password-reset').expect(429);
    const other = await registerShop(http);
    mailer.failWith = 'SMTP';
    expect(
      (
        await http
          .post(root + 'users/' + other.userId + '/send-password-reset')
          .set(a.h)
          .send({ reason })
          .expect(502)
      ).body.code,
    ).toBe('MAIL_FAILED');
    expect(
      (
        await adminSql(
          "SELECT action FROM platform_audit_log WHERE actor_id=$1 AND target_id=$2 AND action='user.send_password_reset'",
          [a.userId, other.userId],
        )
      ).rowCount,
    ).toBe(1);
  });

  it.each(['revoke-sessions', 'reset-2fa'])('%s thu cả hai loại phiên của người trong đội', async (action) => {
    const a = await operator(http, action === 'reset-2fa' ? 'SUPER' : 'ADMIN');
    const b = await operator(http, 'ADMIN', 'staff@example.com');
    await adminSql('UPDATE platform_settings SET require_2fa=true');
    const post = (id: string) => http.post(root + 'users/' + id + '/' + action).set(a.h);
    if (action === 'reset-2fa') {
      await post(b.userId).send({ reason, password: a.password }).expect(400);
      expect(
        (await post(a.userId).send({ reason, password: a.password, otp: a.codes.shift() }).expect(409)).body.code,
      ).toBe('STAFF_PROTECTED');
      await post(b.userId).send({ reason, password: a.password, otp: a.codes.shift() }).expect(200);
      expect((await adminSql('SELECT 1 FROM recovery_codes WHERE user_id=$1', [b.userId])).rowCount).toBe(0);
      expect(
        (
          await http
            .post(root + 'auth/login')
            .send({ email: b.email, password: b.password })
            .expect(403)
        ).body.code,
      ).toBe('STAFF_2FA_REQUIRED');
      expect(mailer.sent.at(-1)!.message.to).toEqual([b.email]);
    } else await post(b.userId).send({ reason }).expect(200);
    await http
      .get(root + 'me')
      .set(b.h)
      .expect(401);
    await http.get('/v1/auth/me').set(b.portal).expect(401);
    await http.post('/v1/auth/refresh').send({ refreshToken: b.refreshToken }).expect(401);
  });

  it('auth/me chỉ cho chủ cửa hàng xem lý do tạm ngưng', async () => {
    const a = await operator(http);
    const owner = await registerShop(http);
    const admin = await registerShop(http);
    const staff = await registerShop(http);
    await addMember(owner.merchantId, admin.userId, 'ADMIN');
    await addMember(owner.merchantId, staff.userId, 'STAFF');
    const shop = async (user: typeof owner) => {
      const { body } = await http.get('/v1/auth/me').set('Authorization', 'Bearer ' + user.accessToken).expect(200);
      return body.merchants.find((m: { id: string }) => m.id === owner.merchantId);
    };
    const url = root + 'shops/' + owner.merchantId;
    await http.post(url + '/suspend').set(a.h).send({ reason, password: a.password }).expect(200);
    expect((await shop(owner)).suspended).toEqual({ at: expect.any(String), reason });
    for (const member of [staff, admin]) {
      expect((await shop(member)).suspended).toStrictEqual({ at: expect.any(String) });
    }
    await http.post(url + '/resume').set(a.h).send({ reason }).expect(200);
    expect(await shop(owner)).not.toHaveProperty('suspended');
  });

  it('tạm ngưng giữ ví, báo từng chủ, lỗi thư vẫn mở lại được và bỏ qua shop đã xóa', async () => {
    const a = await operator(http);
    const s = await registerShop(http);
    const b = await registerShop(http);
    await addMember(s.merchantId, b.userId, 'OWNER');
    await adminSql("UPDATE users SET locale='zh-CN' WHERE id=$1", [b.userId]);
    await publishDraft(http, s.appId, s.h);
    const code = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body.topupCode;
    mailer.sent.length = 0;
    const change = (act: string) =>
      http
        .post(root + 'shops/' + s.merchantId + '/' + act)
        .set(a.h)
        .send({ reason, ...(act === 'suspend' ? { password: a.password } : {}) });
    const live = () => http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId });
    await live().expect(200);
    expect((await change('suspend').expect(200)).body.mailSent).toBe(true);
    expect(mailer.sent).toHaveLength(2);
    for (const { message } of mailer.sent) {
      expect(message.to).toHaveLength(1);
      expect(message.text).toContain(reason);
      expect(message.text).toMatch(message.to[0] === b.email ? /暂停/ : /tạm ngưng/);
    }
    await change('suspend').expect(409);
    await live().expect(404);
    await http.get('/v1/manage/wallet').set(b.h).set('x-merchant-id', s.merchantId).expect(403);
    await platformTransfer(http, { content: code, amount: 20000 }).expect(200);
    mailer.failWith = 'SMTP';
    expect((await change('resume').expect(200)).body.mailSent).toBe(false);
    await live().expect(200);
    expect((await http.get('/v1/manage/wallet').set(s.h).expect(200)).body.balance).toBe(20);
    expect((await change('suspend').expect(200)).body.mailSent).toBe(false);
    await change('resume').expect(200);
    await adminSql("UPDATE merchants SET status='deleted',deleted_at=now() WHERE id=$1", [s.merchantId]);
    await change('resume').expect(409);
    await change('suspend').expect(409);
  });

  it('tìm không dấu, thoát ký tự đặc biệt, lọc ngày và trả thông tin tối thiểu', async () => {
    const a = await operator(http);
    const s = await registerShop(http, 'Đầm Sen %_');
    await adminSql("UPDATE users SET name='Hồng Đào %_' WHERE id=$1", [s.userId]);
    await adminSql(
      "INSERT INTO user_identities(id,user_id,provider,subject) VALUES(gen_random_uuid(),$1,'google','private-subject')",
      [s.userId],
    );
    await adminSql("UPDATE merchants SET plan_expires_at=now()+interval '5 days' WHERE id=$1", [s.merchantId]);
    const search = (type: string, body: object) =>
      http
        .post(root + type + '/search')
        .set(a.h)
        .send(body);
    for (const [type, id, words] of [
      ['users', s.userId, ['hong dao', 'Hồng Đào', '%', '_', s.email]],
      ['shops', s.merchantId, ['dam sen', 'Đầm Sen', '%', '_', s.merchantId]],
    ] as const) {
      for (const q of words) {
        const data = (await search(type, { q, page: 7, plan: 'free' }).expect(200)).body;
        expect(data).toMatchObject({ page: 1, total: 1, items: [{ id }] });
      }
      const detail = (
        await http
          .get(root + type + '/' + id)
          .set(a.h)
          .expect(200)
      ).body;
      expect(JSON.stringify(detail)).not.toMatch(/private-subject|userAgent|passwordHash|secret|"(ip|subject)"/i);
      if (type === 'users') expect(detail).toMatchObject({ providers: ['google'], shops: [{ role: 'OWNER' }] });
      else expect(detail.members[0].email).toBe(s.email);
    }
    await search('users', { from: '2026-01-02', to: '2026-01-01' }).expect(400);
    expect((await search('users', { unverified: true })).body.total).toBe(0);
    expect((await search('shops', { expiring: true, published: false })).body.total).toBe(1);
    expect(
      (
        await http
          .get(root + 'overview')
          .set(a.h)
          .expect(200)
      ).body,
    ).toMatchObject({ newUsers: 2, expiring: 1, published: 0 });
  });

  it('gọi trực tiếp theo vai trò, nhật ký lỗi hủy thay đổi, không đọc dữ liệu kinh doanh', async () => {
    const a = await operator(http);
    const s = await registerShop(http);
    const c = await appRoleClient();
    try {
      await expect(c.query('SELECT platform_overview()')).rejects.toMatchObject({ code: '42501' });
      await c.query("SELECT set_config('app.user_id',$1,false),set_config('app.platform','on',false)", [a.userId]);
      for (const table of ['orders', 'customers', 'bookings', 'security_events']) {
        expect((await c.query('SELECT 1 FROM ' + table + ' WHERE merchant_id=$1', [s.merchantId])).rows).toEqual([]);
      }
      for (const fn of ['platform_lock_user', 'platform_suspend_shop']) {
        const id = fn === 'platform_lock_user' ? s.userId : s.merchantId;
        await expect(c.query('SELECT ' + fn + "($1,' ')", [id])).rejects.toMatchObject({ code: '23514' });
      }
      expect((await adminSql('SELECT disabled_at FROM users WHERE id=$1', [s.userId])).rows[0].disabled_at).toBeNull();
      expect((await adminSql('SELECT status FROM merchants WHERE id=$1', [s.merchantId])).rows[0].status).toBe(
        'active',
      );
      await http.get('/v1/auth/me').set(s.h).expect(200);
      await c.query("SELECT platform_lock_user($1,'A2')", [s.userId]);
      await c.query("SELECT platform_unlock_user($1,'A2')", [s.userId]);
      await c.query("SELECT platform_revoke_sessions($1,'A2')", [s.userId]);
      await c.query("SELECT platform_suspend_shop($1,'A2')", [s.merchantId]);
      await c.query("SELECT platform_resume_shop($1,'A2')", [s.merchantId]);
      await expect(c.query("SELECT platform_note('user.reset_2fa','user',$1,'A2')", [s.userId])).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await c.end();
    }
  });
});
