import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { AccountService } from '../src/auth/account.service';
import { operator } from './platform-fixture';
import { adminSql, appRoleClient, createTestApp, registerShop, resetDb, waitForLocked } from './helpers';

describe('S546 A2b — quản lý thành viên Portal', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const mailer = new CapturingMailSender();
  const clock = { now: () => new Date() };
  const reason = 'Khách gõ sai';
  const token = (i = -1) => mailer.sent.at(i)!.message.text.match(/token=([A-Za-z0-9_-]+)/)![1]!;
  const hash = (t: string) => createHash('sha256').update(t).digest('base64url');
  const sql = async (q: string, p: unknown[] = []) => (await adminSql(q, p)).rows;
  beforeAll(async () => {
    app = await createTestApp({ platformSmtp: true, mailer });
    http = request(app.getHttpServer());
  }, 30000);
  afterAll(async () => app?.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
  });

  async function setup(role = 'ADMIN') {
    const a = await operator(http, role);
    const s = await registerShop(http, 'Tiệm Gõ Sai', 'an@gmial.test', undefined, { verified: false });
    await app.get(AccountService).idle();
    const root = '/v1/platform/users/' + s.userId;
    const post = (path: string, body: object) => http.post(root + '/' + path).set(a.h).send(body);
    const get = (path = '') => http.get(root + path).set(a.h);
    const propose = (email = 'an@gmail.test') => post('request-email', { email, reason, password: a.password });
    return { a, s, root, post, get, propose };
  }
  const login = (email: string, password: string) => http.post('/v1/auth/login').send({ email, password });
  const confirm = (t: string, body: object = {}, h: object = {}) =>
    http.post('/v1/auth/email/verify').set(h as Record<string, string>).send({ token: t, ...body });

  describe('chống chiếm tài khoản', () => {
    it('email đang chờ không mở được tài khoản bằng quên mật khẩu; mở thư mà không biết mật khẩu thì không đổi gì', async () => {
      const { s, propose } = await setup();
      mailer.sent.length = 0;
      expect((await propose().expect(200)).body).toEqual({ ok: true, mailSent: true });
      expect(mailer.sent.map((m) => m.message.to)).toEqual([['an@gmail.test']]);
      const link = token();
      await http.post('/v1/auth/password/forgot').send({ email: 'an@gmail.test' }).expect(202);
      await app.get(AccountService).idle();
      expect(mailer.sent).toHaveLength(1);
      await login('an@gmail.test', s.password).expect(401);
      const peek = (await confirm(link).expect(200)).body;
      expect(peek).toEqual({ email: 'an@gmail.test', verified: false, needs: 'password', change: true });
      expect(JSON.stringify(peek)).not.toContain('gmial');
      await confirm(link, { password: 'sai-mat-khau-1' }).expect(400);
      expect(await sql('SELECT email, pending_email FROM users WHERE id=$1', [s.userId])).toEqual([
        { email: 'an@gmial.test', pending_email: 'an@gmail.test' },
      ]);
    });

    it('khách xác nhận bằng mật khẩu: đổi email, hủy mọi mã cũ, ghi security_events, không báo email cũ', async () => {
      const { s, propose } = await setup();
      const old = token();
      await propose().expect(200);
      const link = token();
      mailer.sent.length = 0;
      expect((await confirm(link, { password: s.password }).expect(200)).body).toEqual({ email: 'an@gmail.test', verified: true, change: true });
      expect(mailer.sent).toHaveLength(0);
      await login('an@gmail.test', s.password).expect(200);
      await login('an@gmial.test', s.password).expect(401);
      await confirm(old, { password: s.password }).expect(400);
      await confirm(link, { password: s.password }).expect(400);
      expect(await sql('SELECT action FROM security_events WHERE user_id=$1', [s.userId])).toEqual([{ action: 'email_changed' }]);
    });

    it('đang đăng nhập đúng tài khoản thì không hỏi mật khẩu; đăng nhập tài khoản khác thì vẫn hỏi', async () => {
      const { s, propose } = await setup();
      const other = await registerShop(http, 'Người khác', 'khac@example.test');
      await propose().expect(200);
      const link = token();
      expect((await confirm(link, {}, other.h).expect(200)).body.verified).toBe(false);
      expect((await confirm(link, {}, s.h).expect(200)).body.verified).toBe(true);
    });

    it('xác minh email cũ, đặt lại mật khẩu, hủy hay khóa đều làm liên kết mới hết hiệu lực', async () => {
      const { s, post, propose } = await setup();
      const old = token();
      await propose().expect(200);
      let link = token();
      await confirm(old, {}, s.h).expect(200);
      await confirm(link, {}, s.h).expect(400);
      expect(await sql('SELECT pending_email FROM users WHERE id=$1', [s.userId])).toEqual([{ pending_email: null }]);

      await adminSql('UPDATE users SET email_verified_at=NULL WHERE id=$1', [s.userId]);
      await propose().expect(200);
      link = token();
      await http.post('/v1/auth/password/forgot').send({ email: s.email }).expect(202);
      await app.get(AccountService).idle();
      await http.post('/v1/auth/password/reset').send({ token: token(), password: s.password }).expect(200);
      await confirm(link, { password: s.password }).expect(400);

      await adminSql('UPDATE users SET email_verified_at=NULL WHERE id=$1', [s.userId]);
      await propose().expect(200);
      link = token();
      await post('cancel-email', { reason }).expect(200);
      await confirm(link, { password: s.password }).expect(400);
      expect((await post('cancel-email', { reason }).expect(409)).body.code).toBe('ALREADY_IN_STATE');

      await propose().expect(200);
      link = token();
      await adminSql('UPDATE users SET disabled_at=now() WHERE id=$1', [s.userId]);
      await confirm(link, { password: s.password }).expect(400);
    });

    it('xác nhận song song với xác minh email cũ: chỉ một việc thắng', async () => {
      const { s, propose } = await setup();
      const old = token();
      await propose().expect(200);
      const link = token();
      const c = await appRoleClient();
      try {
        await c.query('BEGIN');
        await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [s.userId]);
        const both = [confirm(old, { password: s.password }), confirm(link, { password: s.password })].map((r) => r.then((x) => x.status));
        await waitForLocked(2);
        await c.query('COMMIT');
        expect((await Promise.all(both)).sort()).toEqual([200, 400]);
      } finally {
        await c.end();
      }
      const [u] = await sql('SELECT email, pending_email, email_verified_at IS NOT NULL AS v FROM users WHERE id=$1', [s.userId]);
      expect(u.pending_email).toBeNull();
      expect(u.v).toBe(true);
    });

    it('hai tài khoản cùng chờ một email: người sau nhận EMAIL_TAKEN', async () => {
      const { a, s, propose } = await setup();
      const b = await registerShop(http, 'B', 'b@example.test', undefined, { verified: false });
      await propose().expect(200);
      const first = token();
      await http.post('/v1/platform/users/' + b.userId + '/request-email').set(a.h)
        .send({ email: 'an@gmail.test', reason, password: a.password }).expect(200);
      const second = token();
      await confirm(first, { password: s.password }).expect(200);
      expect((await confirm(second, { password: b.password }).expect(409)).body.code).toBe('EMAIL_TAKEN');
    });

    it('chỉ tài khoản chưa xác minh, không khóa, ngoài đội; email chưa ai dùng', async () => {
      const { a, s, propose } = await setup();
      expect((await propose(a.email).expect(409)).body.code).toBe('EMAIL_TAKEN');
      expect((await http.post('/v1/platform/users/' + a.userId + '/request-email').set(a.h)
        .send({ email: 'x@example.test', reason, password: a.password }).expect(409)).body.code).toBe('STAFF_PROTECTED');
      await http.post('/v1/platform/users/' + s.userId + '/request-email').set(a.h).send({ email: 'x@example.test', reason }).expect(400);
      await adminSql('UPDATE users SET email_verified_at=now() WHERE id=$1', [s.userId]);
      expect((await propose('x@example.test').expect(409)).body.code).toBe('EMAIL_VERIFIED');
    });

    it('thư lỗi vẫn giữ đề nghị; gửi lại hủy liên kết cũ', async () => {
      const { post, get, propose, s } = await setup();
      mailer.failWith = 'SMTP';
      expect((await propose().expect(200)).body).toEqual({ ok: true, mailSent: false });
      mailer.failWith = null;
      expect((await get().expect(200)).body.pendingEmail).toBe('an@gmail.test');
      await post('resend-email', { reason }).expect(200);
      const first = token();
      await post('resend-email', { reason }).expect(200);
      await confirm(first, { password: s.password }).expect(400);
      await confirm(token(), { password: s.password }).expect(200);
    });
  });

  it('saas_app không ghi được email, pending_email, ghi chú; account_seen chỉ ghi người trong ngữ cảnh', async () => {
    const { s } = await setup();
    const c = await appRoleClient();
    try {
      for (const q of [
        "UPDATE users SET email='x@example.test'",
        "UPDATE users SET pending_email='x@example.test'",
        "UPDATE users SET name='x'",
        'UPDATE users SET last_seen_at=now()',
        "INSERT INTO platform_user_notes(user_id,author_name,body,client_ref) VALUES(gen_random_uuid(),'a','a',gen_random_uuid())",
        'DELETE FROM platform_user_notes',
      ])
        await expect(c.query(q)).rejects.toMatchObject({ code: '42501' });
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [s.userId]);
      for (const [q, p] of [
        ['SELECT platform_add_note($1,$2,$3)', [s.userId, 'x', randomUUID()]],
        ['SELECT * FROM platform_user_history($1,10,0)', [s.userId]],
        ['SELECT platform_rename_user($1,$2,$3)', [s.userId, 'x', 'x']],
        ['SELECT platform_request_email($1,$2,$3)', [s.userId, 'x@example.test', 'x']],
        ['SELECT platform_resend_email($1,$2)', [s.userId, 'x']],
        ['SELECT platform_cancel_email($1,$2)', [s.userId, 'x']],
      ] as const)
        await expect(c.query(q, [...p])).rejects.toMatchObject({ code: '42501' });
      await adminSql('UPDATE users SET last_seen_at=NULL');
      await c.query('SELECT account_seen(now())');
      expect(await sql('SELECT id FROM users WHERE last_seen_at IS NOT NULL')).toEqual([{ id: s.userId }]);
      expect((await c.query('SELECT account_apply_email($1,now(),$2) AS e', [hash('khong-co'), '1'])).rows[0].e).toBeNull();
    } finally {
      await c.end();
    }
  });

  it('ngày dùng: ghi một lần mỗi ngày Việt Nam, phiên Admin không tính, lọc 30 ngày', async () => {
    const { a, s, get } = await setup();
    const seen = async () => (await sql('SELECT last_seen_at FROM users WHERE id=$1', [s.userId]))[0].last_seen_at as Date;
    const first = await seen();
    expect(first).toBeTruthy();
    await login(s.email, s.password).expect(200);
    expect(await seen()).toEqual(first);
    await adminSql("UPDATE users SET last_seen_at=now()-interval '40 days', created_at=now()-interval '90 days' WHERE id=$1", [s.userId]);
    const search = async () =>
      (await http.post('/v1/platform/users/search').set(a.h).send({ inactive: true }).expect(200)).body.items;
    expect((await search()).map((u: { id: string }) => u.id)).toEqual([s.userId]);
    await adminSql('UPDATE users SET last_seen_at=NULL WHERE id=$1', [s.userId]);
    expect(await search()).toHaveLength(1);
    await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200);
    expect((await get().expect(200)).body.lastSeenAt).toBeTruthy();
    expect(await search()).toHaveLength(0);
    await adminSql('UPDATE users SET last_seen_at=NULL WHERE id=$1', [a.userId]);
    await http.post('/v1/auth/refresh').send({ refreshToken: a.refreshToken }).expect(200);
    expect((await sql('SELECT last_seen_at FROM users WHERE id=$1', [a.userId]))[0].last_seen_at).toBeNull();
  });

  it('ghi chú: bấm hai lần một dòng, không vào nhật ký, client_ref dùng lại thì từ chối', async () => {
    const { s, post, get, a } = await setup();
    const clientRef = randomUUID();
    const body = 'Gọi 0901234567 đã hướng dẫn';
    const [x, y] = await Promise.all([post('notes', { body, clientRef }), post('notes', { body, clientRef })]);
    expect([x.status, y.status]).toEqual([200, 200]);
    const list = (await get('/notes').expect(200)).body;
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ body, author: expect.any(String) });
    await post('notes', { body: 'khác', clientRef }).expect(409);
    await post('notes', { body: '   ', clientRef: randomUUID() }).expect(400);
    await post('notes', { body: 'x'.repeat(501), clientRef: randomUUID() }).expect(400);
    expect(JSON.stringify(await sql('SELECT * FROM platform_audit_log WHERE target_id=$1', [s.userId]))).not.toContain('0901234567');
    await adminSql('DELETE FROM platform_admins WHERE user_id=$1', [a.userId]);
    await get('/notes').expect(403);
  });

  it('lịch sử: ADMIN đọc được việc user.*, không có IP hay giá trị trước sau, không mở được Nhật ký', async () => {
    const { s, post, get, a } = await setup();
    await post('rename', { name: '  Nguyễn Văn An ', reason }).expect(200);
    expect((await post('rename', { name: 'Nguyễn Văn An', reason }).expect(409)).body.code).toBe('ALREADY_IN_STATE');
    await post('rename', { name: '', reason }).expect(400);
    expect((await http.post('/v1/platform/users/' + a.userId + '/rename').set(a.h).send({ name: 'X', reason }).expect(409)).body.code)
      .toBe('STAFF_PROTECTED');
    await post('revoke-sessions', { reason: 'Mất máy' }).expect(200);
    const h = (await get('/history').expect(200)).body;
    expect(h.total).toBe(2);
    expect(h.items.map((i: { action: string }) => i.action)).toEqual(['user.revoke_sessions', 'user.rename']);
    expect(Object.keys(h.items[0]).sort()).toEqual(['action', 'actor', 'createdAt', 'id', 'reason']);
    expect((await get('/history?page=2').expect(200)).body.total).toBe(2);
    await http.get('/v1/platform/audit').set(a.h).expect(403);
    expect((await sql('SELECT name FROM users WHERE id=$1', [s.userId]))[0].name).toBe('Nguyễn Văn An');
  });
});
