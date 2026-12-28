import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { hashPassword } from '../src/auth/password';
import { totpNow } from '../src/auth/totp';
import { operator } from './platform-fixture';
import { TestClock, adminSql, appRoleClient, createTestApp, registerShop, resetDb } from './helpers';

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('S538 — tài khoản của chính người trong đội nền tảng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  beforeAll(async () => {
    app = await createTestApp({ clock });
    await app.listen(0, '127.0.0.1');
    http = request(app.getHttpServer());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => { clock.advance(3600_000); await resetDb(); });

  const url = (path: string) => '/v1/platform/account' + path;
  const me = (role = 'ADMIN', email = 'ops@example.com') => operator(http, role, email, clock.now());
  type Me = Awaited<ReturnType<typeof me>>;
  const portalLogin = async (o: Me, otp?: string) =>
    ({ authorization: 'Bearer ' + (await http.post('/v1/auth/login').set('user-agent', CHROME).send({ email: o.email, password: o.password, otp }).expect(200)).body.accessToken });
  const idOf = async (o: Me) => (await http.get('/v1/platform/me').set(o.h).expect(200)).body.id as string;
  const notes = async (o: Me) =>
    (await adminSql(`SELECT action, target_id, before, after, reason FROM platform_audit_log WHERE actor_id=$1 AND action LIKE 'account.%' ORDER BY created_at`, [await idOf(o)])).rows;
  const sessions = async (o: Me) => (await http.get(url('/sessions')).set(o.h).expect(200)).body.items as { id: string; scope: string; current: boolean; userAgent: string | null }[];

  it('phiên Portal và khách không có phiên đều không vào được', async () => {
    const o = await me();
    const s = await registerShop(http);
    const calls: ['get' | 'put' | 'post', string][] = [['put', ''], ['post', '/password'], ['get', '/sessions'], ['post', '/sessions/revoke-others'],
      ['post', '/2fa/setup'], ['post', '/2fa/enable'], ['post', '/2fa/disable'], ['post', '/2fa/recovery-codes']];
    for (const [verb, path] of calls) {
      await http[verb](url(path)).expect(401);
      await http[verb](url(path)).set(o.portal).expect(403);
      await http[verb](url(path)).set(s.h).expect(403);
    }
  });

  it.each(['SUPER', 'ADMIN'])('%s sửa tên của mình, có nhật ký trước và sau, không đụng người khác', async (role) => {
    const o = await me(role);
    const other = await registerShop(http);
    await http.put(url('')).set(o.h).send({ name: '  Lan Anh ' }).expect(200, { name: 'Lan Anh' });
    expect((await http.get('/v1/platform/me').set(o.h)).body.name).toBe('Lan Anh');
    expect((await http.get('/v1/auth/me').set(other.h)).body.user.name).not.toBe('Lan Anh');
    // Lưu lại đúng tên cũ thì không thêm dòng nhật ký.
    await http.put(url('')).set(o.h).send({ name: 'Lan Anh' }).expect(200);
    const [note, ...rest] = await notes(o);
    expect(rest).toEqual([]);
    expect(note).toMatchObject({ action: 'account.name', target_id: await idOf(o), after: { name: 'Lan Anh' } });
    for (const body of [{ name: ' ' }, { name: 'x'.repeat(121) }, { name: 'A', email: 'x@example.com' }, { name: 'A', id: await idOf(o) }, {}])
      await http.put(url('')).set(o.h).send(body).expect(400);
  });

  it('đổi mật khẩu: máy khác bị đăng xuất, máy này ở lại, chỉ mật khẩu mới dùng được', async () => {
    const o = await me();
    const phone = await portalLogin(o, o.codes.shift());
    const next = 'mat-khau-moi-2026';
    await http.post(url('/password')).set(o.h).send({ current: o.password, password: next }).expect(200, { ok: true });
    await http.get('/v1/platform/me').set(o.h).expect(200);
    await http.get('/v1/auth/me').set(phone).expect(401);
    await http.get('/v1/auth/me').set(o.portal).expect(401);
    const login = (password: string) => http.post('/v1/auth/login').send({ email: o.email, password, otp: o.codes[0] });
    expect((await login(o.password)).status).toBe(401);
    expect((await login(next)).status).toBe(200);
    const all = await notes(o);
    expect(all.map((n) => n.action)).toEqual(['account.password']);
    expect(JSON.stringify(all)).not.toContain(next);
  });

  it('đổi mật khẩu: sai mật khẩu cũ, quá ngắn, trùng cũ đều giữ nguyên', async () => {
    const o = await me();
    const send = (current: string, password: string) => http.post(url('/password')).set(o.h).send({ current, password });
    expect((await send('sai-mat-khau-cu', 'mat-khau-moi-2026')).body.code).toBe('WRONG_PASSWORD');
    expect((await send(o.password, 'ngan')).status).toBe(400);
    expect((await send(o.password, o.password)).status).toBe(400);
    expect((await adminSql('SELECT failed_logins FROM users WHERE id=$1', [await idOf(o)])).rows[0].failed_logins).toBe(1);
    await http.get('/v1/auth/me').set(o.portal).expect(200);
    expect(await notes(o)).toEqual([]);
  });

  it('đổi mật khẩu không xóa số lần nhập sai mã 2 lớp', async () => {
    const o = await me();
    await http.post(url('/2fa/disable')).set(o.h).send({ password: o.password, code: '0000-0000' }).expect(400);
    await http.post(url('/password')).set(o.h).send({ current: o.password, password: 'mat-khau-moi-2026' }).expect(200);
    expect((await adminSql('SELECT failed_logins FROM users WHERE id=$1', [await idOf(o)])).rows[0].failed_logins).toBe(1);
  });

  it('liên kết đặt lại mật khẩu đã gửi trước đó hết hiệu lực sau khi đổi', async () => {
    const o = await me();
    const id = await idOf(o);
    await adminSql(`INSERT INTO account_tokens (user_id, kind, token_hash, email, expires_at) VALUES ($1,'reset_password','x',$2, now() + interval '1 day')`, [id, o.email]);
    await http.post(url('/password')).set(o.h).send({ current: o.password, password: 'mat-khau-moi-2026' }).expect(200);
    expect((await adminSql(`SELECT count(*)::int AS n FROM account_tokens WHERE user_id=$1 AND kind='reset_password' AND used_at IS NULL`, [id])).rows[0].n).toBe(0);
  });

  it('danh sách thiết bị chỉ có phiên còn sống của mình, không lộ mã phiên bí mật', async () => {
    const o = await me();
    await me('ADMIN', 'khac@example.com');
    await portalLogin(o, o.codes.shift());
    const gone = await portalLogin(o, o.codes.shift());
    await http.post('/v1/auth/logout').set(gone).expect(204);
    const list = await sessions(o);
    // Bật 2 lớp giữ phiên đăng ký, cộng phiên Portal vừa đăng nhập và phiên quản trị này.
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ current: true, scope: 'admin' });
    expect(list.filter((s) => s.current)).toHaveLength(1);
    expect(list.some((s) => s.userAgent === CHROME && s.scope === 'portal')).toBe(true);
    expect(Object.keys(list[0]!).sort()).toEqual(['current', 'id', 'lastActiveAt', 'scope', 'userAgent']);
  });

  it('làm mới phiên giữ tên thiết bị lúc đăng nhập', async () => {
    const o = await me();
    const { body } = await http.post('/v1/auth/login').set('user-agent', CHROME).send({ email: o.email, password: o.password, otp: o.codes.shift() }).expect(200);
    await http.post('/v1/auth/refresh').set('user-agent', 'node').send({ refreshToken: body.refreshToken }).expect(200);
    expect((await sessions(o)).map((s) => s.userAgent)).toContain(CHROME);
    expect((await sessions(o)).map((s) => s.userAgent)).not.toContain('node');
  });

  it('đăng xuất một máy: theo cả lượt đăng nhập dù phiên vừa làm mới; không đụng máy của người khác', async () => {
    const o = await me();
    const other = await me('ADMIN', 'khac@example.com');
    const { body } = await http.post('/v1/auth/login').set('user-agent', CHROME).send({ email: o.email, password: o.password, otp: o.codes.shift() }).expect(200);
    const target = (await sessions(o)).find((s) => s.userAgent === CHROME)!;
    const fresh = await http.post('/v1/auth/refresh').send({ refreshToken: body.refreshToken }).expect(200);
    const theirs = (await sessions(other))[0]!;
    await http.post(url(`/sessions/${theirs.id}/revoke`)).set(o.h).send({}).expect(404);
    await http.get('/v1/platform/me').set(other.h).expect(200);

    await http.post(url(`/sessions/${target.id}/revoke`)).set(o.h).send({}).expect(200, { ok: true });
    await http.get('/v1/auth/me').set({ authorization: 'Bearer ' + fresh.body.accessToken }).expect(401);
    await http.get('/v1/auth/me').set(o.portal).expect(200);
    // Bấm lần hai không báo lỗi và không ghi thêm nhật ký.
    await http.post(url(`/sessions/${target.id}/revoke`)).set(o.h).send({}).expect(200);
    expect((await notes(o)).map((n) => n.action)).toEqual(['account.session']);

    const mine = (await sessions(o)).find((s) => s.current)!;
    await http.post(url(`/sessions/${mine.id}/revoke`)).set(o.h).send({}).expect(400);
    await http.get('/v1/platform/me').set(o.h).expect(200);
  });

  it('đăng xuất mọi máy khác', async () => {
    const o = await me();
    const other = await me('ADMIN', 'khac@example.com');
    await portalLogin(o, o.codes.shift());
    await http.post(url('/sessions/revoke-others')).set(o.h).send({}).expect(200, { ok: true });
    expect(await sessions(o)).toHaveLength(1);
    await http.get('/v1/platform/me').set(other.h).expect(200);
    expect((await notes(o)).map((n) => n.action)).toEqual(['account.sessions']);
  });

  it('tắt, bật lại 2 lớp và tạo mã dự phòng ngay trong trang quản trị', async () => {
    const o = await me();
    const post = (path: string, body: object = {}) => http.post(url('/2fa/' + path)).set(o.h).send(body);
    const fresh = await post('recovery-codes', { password: o.password, code: o.codes.shift() }).expect(200);
    expect(fresh.body.recoveryCodes).toHaveLength(8);
    expect((await post('disable', { password: 'sai-mat-khau', code: fresh.body.recoveryCodes[0] })).body.code).toBe('WRONG_PASSWORD');
    expect((await post('disable', { password: o.password, code: o.codes[0] })).body.code).toBe('INVALID_OTP');
    await post('disable', { password: o.password, code: fresh.body.recoveryCodes[0] }).expect(200, { enabled: false });
    expect((await http.get('/v1/platform/me').set(o.h)).body.twoFactorEnabled).toBe(false);

    const { secret, otpauthUri } = (await post('setup').expect(200)).body;
    expect(otpauthUri).toMatch(/^otpauth:/);
    expect((await post('enable', { password: o.password, code: '000000' })).body.code).toBe('INVALID_OTP');
    const code = totpNow(secret, Math.floor(clock.now().getTime() / 1000));
    expect((await post('enable', { password: 'sai-mat-khau', code })).body.code).toBe('WRONG_PASSWORD');
    const on = await post('enable', { password: o.password, code }).expect(200);
    expect(on.body.recoveryCodes).toHaveLength(8);
    await http.get('/v1/platform/me').set(o.h).expect(200);
    await http.get('/v1/auth/me').set(o.portal).expect(401);
    const all = await notes(o);
    expect(all.map((n) => n.action)).toEqual(['account.recovery_codes', 'account.2fa_off', 'account.2fa_on']);
    expect(JSON.stringify(all)).not.toContain(secret);
  });

  it('nền tảng đang bắt buộc 2 lớp thì không tắt được', async () => {
    const o = await me();
    await adminSql('UPDATE platform_settings SET require_2fa = true');
    expect((await http.post(url('/2fa/disable')).set(o.h).send({ password: o.password, code: o.codes[0] })).body.code).toBe('STAFF_NEEDS_2FA');
    expect(await notes(o)).toEqual([]);
  });

  it('nhật ký lỗi thì thay đổi cũng không xảy ra', async () => {
    const o = await me();
    const before = (await http.get('/v1/platform/me').set(o.h)).body.name;
    await adminSql('ALTER FUNCTION platform_account_note(text,jsonb,jsonb) RENAME TO platform_account_note_off');
    try {
      await http.put(url('')).set(o.h).send({ name: 'Không được lưu' }).expect(500);
      await http.post(url('/password')).set(o.h).send({ current: o.password, password: 'mat-khau-moi-2026' }).expect(500);
      await http.post(url('/2fa/disable')).set(o.h).send({ password: o.password, code: o.codes[0] }).expect(500);
    } finally {
      await adminSql('ALTER FUNCTION platform_account_note_off(text,jsonb,jsonb) RENAME TO platform_account_note');
    }
    expect((await http.get('/v1/platform/me').set(o.h)).body).toMatchObject({ name: before, twoFactorEnabled: true });
    await http.post('/v1/auth/login').send({ email: o.email, password: o.password, otp: o.codes[0] }).expect(200);
  });

  it('hàm ghi nhật ký chỉ nhận thao tác đã khai và người trong đội', async () => {
    const o = await me();
    const s = await registerShop(http);
    const outsider = (await http.get('/v1/auth/me').set(s.h)).body.user.id;
    const c = await appRoleClient();
    const call = async (user: string, action: string, platform = 'on') => {
      await c.query('BEGIN');
      try {
        await c.query("SELECT set_config('app.user_id',$1,true), set_config('app.platform',$2,true)", [user, platform]);
        await c.query('SELECT platform_account_note($1,NULL,NULL)', [action]);
        return 'ok';
      } catch (e) {
        return (e as { code: string }).code;
      } finally {
        await c.query('ROLLBACK');
      }
    };
    try {
      const id = await idOf(o);
      expect(await call(id, 'account.password')).toBe('ok');
      expect(await call(id, 'staff.add')).toBe('42501');
      expect(await call(id, 'account.password', 'off')).toBe('42501');
      expect(await call(outsider, 'account.password')).toBe('42501');
    } finally {
      await c.end();
    }
  });

  it('phiên bị thu hồi trong lúc đổi mật khẩu thì không đổi được', async () => {
    const o = await me();
    const id = await idOf(o);
    const lock = await appRoleClient();
    await lock.query('BEGIN');
    await lock.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [id]);
    const waiting = http.post(url('/password')).set(o.h).send({ current: o.password, password: 'mat-khau-moi-2026' }).then((r) => r);
    try {
      const hash = await hashPassword('dat-lai-qua-thu-2026');
      await new Promise((r) => setTimeout(r, 1500));
      await lock.query('UPDATE users SET password_hash=$2 WHERE id=$1', [id, hash]);
      await lock.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1', [id]);
      await lock.query('COMMIT');
      // 401 khi đã qua bước kiểm mật khẩu, 400 khi chưa kịp: cả hai đều không được ghi đè mật khẩu vừa đặt lại.
      expect([400, 401]).toContain((await waiting).status);
      expect((await adminSql('SELECT password_hash FROM users WHERE id=$1', [id])).rows[0].password_hash).toBe(hash);
    } finally {
      await lock.end();
    }
  });
});
