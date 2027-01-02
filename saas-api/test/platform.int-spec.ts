import { PLATFORM_PERMISSIONS, type PlatformRole } from '@saas/schema';
import { operator, enableOtp } from './platform-fixture';
import { setPlatformAdmin } from '../scripts/platform-admin';
import request from 'supertest';
import { testMigration } from './migration-fixture';
import { Logger, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TEST_DB_ADMIN_URL, TestClock, adminSql, appRoleClient, createTestApp, registerShop, resetDb, topUp, platformTransfer } from './helpers';

const routes = {
  'GET sales-settings': 'settings.manage', 'PUT sales-settings/support': 'settings.manage',
  'PUT sales-settings/features': 'settings.manage', 'PUT sales-settings/addons': 'settings.manage',
  'PUT sales-settings/free-plan': 'settings.manage',
  'GET credit-limits': 'money.read', 'PUT credit-limits': 'money.limits',
  'GET shops/:id/ledger': 'money.read', 'POST shops/:id/credit-adjustments': 'money.adjust',
  'GET bank-accounts': 'bank.manage', 'POST bank-accounts': 'bank.manage',
  'PUT bank-accounts/sepay-api': 'bank.manage', 'DELETE bank-accounts/sepay-api': 'bank.manage',
  'PUT bank-accounts/:id': 'bank.manage', 'POST bank-accounts/:id/disable': 'bank.manage',
  'GET miniapps': 'customers.read', 'GET miniapps/:shopId': 'customers.read',
  'PUT miniapps/:shopId/support': 'customers.support',
  'GET users/:id/features': 'plans.read', 'GET shops/:id/features': 'plans.read',
  'PUT users/:id/features/:key': 'plans.grant', 'PUT shops/:id/features/:key': 'plans.grant',
  'GET users/:id/notes': 'customers.read', 'GET users/:id/history': 'customers.read',
  'POST users/:id/notes': 'customers.support',
  'POST users/:id/rename': 'customers.support',
  'POST users/:id/request-email': 'customers.support',
  'POST users/:id/resend-email': 'customers.support',
  'POST users/:id/cancel-email': 'customers.support',
  'GET overview': 'overview.read', 'POST users/search': 'customers.read', 'GET users/:id': 'customers.read',
  'POST shops/search': 'customers.read', 'GET shops/:id': 'customers.read',
  'POST users/:id/delete': 'customers.delete',
  'POST users/:id/lock': 'customers.lock', 'POST users/:id/unlock': 'customers.lock',
  'POST shops/:id/suspend': 'customers.lock', 'POST shops/:id/resume': 'customers.lock',
  'POST users/:id/revoke-sessions': 'customers.support', 'POST users/:id/reset-2fa': 'customers.reset_2fa',
  'POST users/:id/resend-verification': 'customers.support', 'POST users/:id/send-password-reset': 'customers.support',
  'POST auth/login': 'public', 'POST auth/logout': 'session', 'GET me': 'session',
  'GET staff': 'staff.manage', 'POST staff': 'staff.manage', 'GET security': 'staff.manage', 'PUT security': 'staff.manage',
  'POST staff/:userId/remove': 'staff.manage', 'GET audit': 'audit.read',
  'GET topups': 'money.read', 'GET wallets/:code': 'money.read', 'GET invoices': 'money.read',
  'GET invoices/summary': 'money.read', 'POST invoices/:id/revise': 'money.settle',
  'POST invoices/:id/issue': 'money.settle', 'POST topups/:id/assign': 'money.settle',
  'POST topups/:id/close': 'money.settle',
  'PUT account': 'session', 'POST account/password': 'session', 'GET account/sessions': 'session',
  'POST account/sessions/revoke-others': 'session', 'POST account/sessions/:id/revoke': 'session',
  'POST account/2fa/setup': 'session', 'POST account/2fa/enable': 'session', 'POST account/2fa/disable': 'session',
  'POST account/2fa/recovery-codes': 'session',
};

/** Lệnh không cần nội dung gửi kèm nên gọi trống vẫn chạy tới nghiệp vụ. */
const noBody: Record<string, number> = {
  'GET miniapps/:shopId': 404, // Cửa hàng của người kiểm thử chưa xuất bản.
  'POST account/sessions/revoke-others': 200, 'POST account/sessions/:id/revoke': 404, 'POST account/2fa/setup': 409,
};

describe('S511 — phân quyền nền tảng', () => {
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

  it('mọi route platform đăng ký trong Nest đều khai quyền', () => {
    const seen: Record<string, string> = {};
    for (const m of app.get(ModulesContainer).values()) {
      for (const { metatype } of m.controllers.values()) {
        if (!metatype) continue;
        const base = Reflect.getMetadata(PATH_METADATA, metatype);
        for (const name of Object.getOwnPropertyNames(metatype.prototype)) {
          const f = metatype.prototype[name];
          if (typeof f !== 'function') continue;
          const method = Reflect.getMetadata(METHOD_METADATA, f);
          if (method === undefined) continue;
          const path = (base + '/' + Reflect.getMetadata(PATH_METADATA, f)).replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
          if (!path.startsWith('v1/platform/')) continue;
          const key = RequestMethod[method] + ' ' + path.slice('v1/platform/'.length);
          expect(seen[key]).toBeUndefined();
          seen[key] = Reflect.getMetadata('platformCan', f) ?? 'THIẾU';
        }
      }
    }
    expect(seen).toEqual(routes);
  });

  it('không còn policy, hàm hoặc overload dùng quyền cũ', async () => {
    const r = await adminSql(`SELECT policyname AS name FROM pg_policies WHERE concat(qual, with_check) ILIKE '%is_platform_admin%'
      UNION ALL SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname <> 'is_platform_admin'
      AND prosrc ILIKE '%is_platform_admin%'`);
    expect(r.rows).toEqual([]);
  });

  it('người ngoài nhập đúng hoặc sai đều nhận cùng lỗi', async () => {
    const s = await registerShop(http);
    const login = (password: string) => http.post('/v1/platform/auth/login').send({ email: s.email, password }).expect(401);
    const wrong = await login(s.password + 'x');
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    expect((await login(s.password)).body).toEqual(wrong.body);
  });

  const op = (role: string) => operator(http, role, role.toLowerCase() + '@example.com', clock.now());
  const root = '/v1/platform/';
  const refresh = (refreshToken: string) => http.post('/v1/auth/refresh').send({ refreshToken });
  const auth = (t: string) => ({ authorization: 'Bearer ' + t });

  it.each(['SUPER', 'ADMIN', 'outside', 'portal'])('HTTP thật và quyền DB — %s', async (role) => {
    const outside = role === 'outside';
    const portal = role === 'portal';
    const a = outside ? await registerShop(http) : await op(portal ? 'SUPER' : role);
    const headers = 'portal' in a && portal ? a.portal : a.h;
    const money = role === 'SUPER' || role === 'ADMIN';
    if (!portal && !outside) {
      const me = (await http.get(root + 'me').set(headers).expect(200)).body;
      expect(me.role).toBe(role);
      expect(me.permissions.sort()).toEqual([...PLATFORM_PERMISSIONS[role as PlatformRole]].sort());
    }
    for (const [key, perm] of Object.entries(routes)) {
      if (perm === 'public' || key === 'POST auth/logout') continue;
      const [method, path] = key.split(' ') as [string, string];
      const url = root + path.replace(':shopId', a.merchantId).replace(/:(id|userId)/, path.startsWith('shops/') ? a.merchantId : a.userId).replace(':key', 'stock').replace(':code', 'NAP0000000000');
      const r = await (method === 'GET' ? http.get(url) : method === 'PUT' ? http.put(url) : method === 'DELETE' ? http.delete(url) : http.post(url)).set(headers);
      const allowed = perm === 'session' || (money && (PLATFORM_PERMISSIONS[role as PlatformRole] as readonly string[]).includes(perm));
      const status = outside || portal || !allowed ? 403 : noBody[key] ?? (method !== 'GET' ? 400 : path.includes(':code') ? 404 : 200);
      expect([key, r.status]).toEqual([key, status]);
      if (status === 403) expect(r.body.code).toBe(outside || portal ? 'ADMIN_SESSION_REQUIRED' : 'PLATFORM_FORBIDDEN');
    }
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform',$2,false)", [a.userId, portal ? 'off' : 'on']);
      const perms = [...new Set(Object.values(PLATFORM_PERMISSIONS).flat()), 'unknown'];
      const db = await c.query('SELECT perm FROM unnest($1::text[]) perm WHERE platform_can(perm)', [perms]);
      expect(db.rows.map((x) => x.perm).sort()).toEqual(outside || portal ? [] : [...PLATFORM_PERMISSIONS[role as PlatformRole]].sort());
      const denied = [
        'wallet_ensure($1)',
        ...(!money ? ["platform_adjust_credit($1,1,'OTHER','x','x',gen_random_uuid())", 'platform_shop_ledger($1,1,10)'] : []),
        ...(role !== 'SUPER' ? ["platform_set_adjust_limits(1,2,$1::text,1000,5000)",
          "platform_set_sales_settings('support',1,'{}',$1::text)"] : []),
        ...(!money ? ["platform_reset_2fa($1,'x')", "platform_delete_member($1,'x','x')"] : []),
        ...(!money ? ["platform_lock_user($1,'x')","platform_unlock_user($1,'x')","platform_revoke_sessions($1,'x')",
          "platform_suspend_shop($1,'x')","platform_resume_shop($1,'x')","platform_note('user.resend_verification','user',$1,'x')",
          "platform_note('user.send_password_reset','user',$1,'x')","platform_providers($1)"] : []),
        ...(!money ? ["platform_assign_topup($1,'X','x',10)", "platform_close_topup($1,'IGNORED','x')",
          "platform_issue_invoice($1,'X','1',current_date)", "platform_revise_invoice($1,'CORRECTED','X','1',current_date,'x')"] : []),
        ...(role !== 'SUPER' ? ["platform_change_bank('disable',$1::text,null,null,'x',null)", "platform_set_staff($1,'ADMIN','x')", "platform_set_require_2fa(false,$1::text)", "platform_remove_staff($1,'x')"] : []),
        "platform_note('other','user',$1,'x')", "platform_cli_staff($1,'SUPER','x')",
        "platform_change_staff($1,'SUPER','x',true)",
        "platform_log('auth.login','user',$1,'x',null,null,null,'x',true)",
        ...(outside || portal ? ["platform_logout($1)", "platform_note('auth.login','user',$1,'x')"] : []),
      ];
      for (const fn of denied) await expect(c.query('SELECT ' + fn, [a.userId])).rejects.toMatchObject({ code: '42501' });
      for (const col of ['scope', 'absolute_expires_at']) {
        await expect(c.query('UPDATE auth_sessions SET ' + col + '=' + col)).rejects.toMatchObject({ code: '42501' });
      }
    } finally { await c.end(); }
    await http.post(root + 'auth/logout').set(headers).expect(outside || portal ? 403 : 204);
    if (!outside && !portal) {
      await http.get(root + 'me').set(headers).expect(401);
      const events = await adminSql("SELECT action FROM platform_audit_log WHERE actor_id=$1 ORDER BY created_at", [a.userId]);
      expect(events.rows.map((e) => e.action)).toEqual(['auth.login', 'account.sessions', 'auth.logout']);
    }
  });

  it('Portal của SUPER chỉ đọc shop mình, Admin không dùng được auth và manage', async () => {
    const a = await op('SUPER');
    const b = await registerShop(http);
    await topUp(http, b, 20000);
    const me = (await http.get('/v1/auth/me').set(a.portal).expect(200)).body;
    expect(me.merchants.map((m: any) => m.id)).toEqual([a.merchantId]);
    await http.get('/v1/manage/wallet').set(a.h).set('x-merchant-id', a.merchantId).expect(403);
    await http.get('/v1/auth/me').set(a.h).expect(403);
    await http.get('/v1/manage/wallet').set(a.portal).set('x-merchant-id', b.merchantId).expect(403);
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false)", [a.userId]);
      expect((await c.query('SELECT id FROM merchants')).rows).toEqual([{ id: a.merchantId }]);
      for (const table of ['apps','merchant_members'])
        expect((await c.query('SELECT merchant_id FROM '+table)).rows).toEqual([{merchant_id:a.merchantId}]);
      for (const table of ['invoices','wallets','platform_bank_transactions','platform_audit_log'])
        expect((await c.query('SELECT 1 FROM ' + table)).rows).toEqual([]);
    } finally { await c.end(); }
  });

  it('xoay phiên vẫn hết sau 8 giờ, không thao tác hết sau 45 phút', async () => {
    const a = await op('ADMIN');
    let token = a.refreshToken;
    const deadline = (await http.get(root + 'me').set(a.h)).body.absoluteExpiresAt;
    expect(Date.parse(deadline)).toBeGreaterThan(clock.now().getTime() + 28790_000);
    for (let i = 0; i < 16; i++) {
      clock.advance(29 * 60_000);
      const r = (await refresh(token).expect(200)).body;
      expect(r.remember).toBe(false);
      token = r.refreshToken;
      expect((await http.get(root + 'me').set(auth(r.accessToken)).expect(200)).body.absoluteExpiresAt).toBe(deadline);
    }
    clock.advance(15 * 60_000);
    const last = (await refresh(token).expect(200)).body;
    expect(last.refreshExpiresIn).toBeLessThanOrEqual(60);
    clock.advance(61_000);
    await refresh(last.refreshToken).expect(401);
    await http.get(root + 'me').set(auth(last.accessToken)).expect(401);
    const b = await operator(http, 'ADMIN', 'b@example.com', clock.now());
    clock.advance(45 * 60_000);
    await refresh(b.refreshToken).expect(401);
  });

  it('thêm, gỡ cần xác nhận mới, chỉ thu hồi phiên Admin', async () => {
    const a = await op('SUPER');
    const b = await registerShop(http);
    const codes = await enableOtp(http, b, clock.now());
    const confirm = () => ({ password: a.password, otp: a.codes.shift(), reason: 'Phân công' });
    const add = { ...confirm(), email: b.email };
    await http.post(root + 'staff').set(a.h).send({ ...add, otp: undefined }).expect(400);
    await http.post(root + 'staff').set(a.h).send({ ...add, role: 'SUPER' }).expect(400);
    await http.post(root + 'staff').set(a.h).send(add).expect(201);
    await http.post(root + 'staff').set(a.h).send({ ...confirm(), email: b.email }).expect(400);
    const login = async () => (await http.post(root + 'auth/login').send({ email: b.email, password: b.password, otp: codes.shift() }).expect(200)).body;
    const first = await login();
    const url = root + 'staff/' + b.userId;
    await http.post(url + '/remove').set(a.h).send({ ...add, email: undefined }).expect(400);
    await http.post(url + '/remove').set(a.h).send(confirm()).expect(200);
    await http.get(root + 'me').set(auth(first.accessToken)).expect(401);
    await refresh(first.refreshToken).expect(401);
    await http.get('/v1/auth/me').set(b.h).expect(200);
    const audit = (await http.get(root + 'audit').query({ actorId: a.userId, action: 'staff.remove' }).set(a.h).expect(200)).body;
    expect(audit.total).toBe(1);
    expect(audit.items[0]).toMatchObject({ actorRole: 'SUPER', targetId: b.userId, before: { role: 'ADMIN' }, reason: 'Phân công' });
    expect(JSON.stringify(audit)).not.toContain(a.password);
  });

  it('chặn tự đổi, SUPER, thiếu điều kiện và lệnh thu đồng thời SUPER cuối', async () => {
    const a = await op('SUPER');
    const b = await registerShop(http);
    const confirm = () => ({ password: a.password, otp: a.codes.shift(), reason: 'Phân công' });
    await http.post(root + 'staff/' + a.userId + '/remove').set(a.h).send(confirm()).expect(409);
    await http.post(root + 'staff').set(a.h).send({ ...confirm(), email: a.email }).expect(409);
    await adminSql('UPDATE platform_settings SET require_2fa=true');
    await http.post(root + 'staff').set(a.h).send({ ...confirm(), email: b.email }).expect(422);
    await enableOtp(http, b, clock.now());
    await setPlatformAdmin(TEST_DB_ADMIN_URL, b.email, true, 'SUPER');
    await http.post(root + 'staff/' + b.userId + '/remove').set(a.h).send(confirm()).expect(409);
    const result = await Promise.allSettled([a,b].map((s) => setPlatformAdmin(TEST_DB_ADMIN_URL, s.email, false)));
    expect(result.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect((await adminSql("SELECT 1 FROM platform_admins WHERE role='SUPER'")).rowCount).toBe(1);
  });

  it('chặn tắt 2FA, thiếu mã, thành viên cũ chưa bật 2FA', async () => {
    const a = await op('ADMIN');
    await adminSql('UPDATE platform_settings SET require_2fa=true');
    const r = await http.post('/v1/auth/2fa/disable').set(a.portal).send({ password: a.password, code: a.codes[0] }).expect(409);
    expect(r.body.code).toBe('STAFF_NEEDS_2FA');
    const login = () => http.post(root + 'auth/login').send({ email: a.email, password: a.password });
    expect((await login().expect(401)).body.code).toBe('OTP_REQUIRED');
    await adminSql('UPDATE users SET totp_enabled_at=null, totp_secret_enc=null, totp_last_step=null WHERE id=$1', [a.userId]);
    expect((await login().expect(403)).body.code).toBe('STAFF_2FA_REQUIRED');
    await refresh(a.refreshToken).expect(401);
  });

  it('nhật ký giữ nguyên kể cả với chủ bảng, chặn ghi lỗi và ghi số đúng ngoại lệ BR-A04', async () => {
    const a = await op('SUPER');
    const b = await registerShop(http);
    await topUp(http, b, 50000);
    const id = (await http.get(root + 'invoices').set(a.h)).body[0].id;
    const after = { series: 'X', no: '5', issuedOn: '2026-12-26' };
    const issue = () => http.post(root + 'invoices/' + id + '/issue').set(a.h).send({ ...after, password: a.password });
    await adminSql("ALTER TABLE platform_audit_log ADD CONSTRAINT simulate_failure CHECK (action <> 'invoice.issue') NOT VALID");
    const errors = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try { await issue().expect(500); } finally {
      errors.mockRestore();
      await adminSql('ALTER TABLE platform_audit_log DROP CONSTRAINT simulate_failure');
    }
    expect((await adminSql('SELECT status FROM invoices WHERE id=$1', [id])).rows[0].status).toBe('PENDING');
    await issue().expect(200);
    const log = (await http.get(root + 'audit').set(a.h).query({ merchantId: b.merchantId, action: 'invoice.issue' })).body;
    expect(log.total).toBe(1);
    expect(log.items[0].after).toEqual(after);
    expect(log.items[0]).toMatchObject({ reason: 'Ghi số hóa đơn đã xuất', actorEmail: a.email });
    const c = await appRoleClient();
    try {
      for (const sql of ["UPDATE platform_audit_log SET reason='x'", 'DELETE FROM platform_audit_log', 'TRUNCATE platform_audit_log']) {
        await expect(c.query(sql)).rejects.toMatchObject({ code: '42501' });
        await expect(adminSql(sql)).rejects.toMatchObject({ code: '42501' });
      }
      await expect(c.query('INSERT INTO platform_audit_log DEFAULT VALUES')).rejects.toMatchObject({ code: '42501' });
      expect((await adminSql("SELECT 1 FROM pg_constraint WHERE conrelid='platform_audit_log'::regclass AND contype='f'")).rowCount).toBe(0);
    } finally { await c.end(); }
  });
  it('050 chuyển quản trị cũ thành SUPER và giữ phiên cũ ở Portal', async () => {
    await testMigration('050', async (c, apply) => {
      const user = (await c.query("INSERT INTO users(id,email,name) VALUES (gen_random_uuid(),'old@example.com','A') RETURNING id")).rows[0];
      await c.query('INSERT INTO platform_admins(user_id) VALUES ($1)', [user.id]);
      await c.query('INSERT INTO auth_sessions(id,user_id,family_id,refresh_hash,expires_at) VALUES (gen_random_uuid(),$1,gen_random_uuid(),gen_random_uuid()::text,now())', [user.id]);
      await apply();
      expect((await c.query('SELECT role FROM platform_admins')).rows).toEqual([{ role: 'SUPER' }]);
      expect((await c.query('SELECT scope, absolute_expires_at FROM auth_sessions')).rows).toEqual([{ scope: 'portal', absolute_expires_at: null }]);
      await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.platform','on',true)", [user.id]);
      const can = async () => (await c.query("SELECT platform_can('money.settle') AS ok")).rows[0].ok;
      expect(await can()).toBe(true);
      await c.query('UPDATE platform_settings SET require_2fa=true');
      expect(await can()).toBe(false);
      await c.query('DELETE FROM platform_settings');
      expect(await can()).toBe(false);
    });
  }, 30000);

  it.each(['SUPER', 'ADMIN'])('%s xử lý được cả bốn thao tác tiền, mỗi lần ghi đúng một dòng', async (role) => {
    const a = await op(role);
    const b = await registerShop(http);
    const code = (await http.get('/v1/manage/wallet').set(b.h)).body.topupCode;
    await http.get(root + 'wallets/' + code).set(a.h).expect(200);
    for (const amount of [15000, 20000]) await platformTransfer(http, { content: 'x', amount }).expect(200);
    const [one, two] = (await http.get(root + 'topups').set(a.h)).body;
    const payment = { note: 'Đối soát', password: a.password };
    await http.post(root + 'topups/' + one.id + '/assign').set(a.h).send({ ...payment, code }).expect(200);
    await http.post(root + 'topups/' + two.id + '/close').set(a.h).send({ ...payment, resolution: 'IGNORED' }).expect(200);
    const inv = (await http.get(root + 'invoices').set(a.h)).body[0];
    const url = root + 'invoices/' + inv.id;
    const issue = { series: 'X', no: '1', issuedOn: '2026-12-26', password: a.password };
    await http.post(url + '/issue').set(a.h).send(issue).expect(200);
    await http.post(url + '/revise').set(a.h).send({ ...issue, action: 'CORRECTED', no: '2', reason: 'Sửa số' }).expect(200);
    const r = await adminSql('SELECT action FROM platform_audit_log WHERE actor_id=$1 ORDER BY created_at', [a.userId]);
    expect(r.rows.map((x) => x.action)).toEqual(['auth.login', 'topup.assign', 'topup.close', 'invoice.issue', 'invoice.revise']);
  });

  describe('công tắc bắt buộc 2 lớp (S518)', () => {
    /** Quản trị viên chưa bật 2 lớp. */
    const plain = async (role: string, email: string) => {
      const s = await registerShop(http, 'Đội', email);
      await adminSql('UPDATE users SET email_verified_at=now() WHERE id=$1', [s.userId]);
      await setPlatformAdmin(TEST_DB_ADMIN_URL, email, true, role);
      const signIn = () => http.post(root + 'auth/login').send({ email, password: s.password });
      const { body } = await signIn().expect(200);
      return { ...s, signIn, h: auth(body.accessToken), refreshToken: body.refreshToken };
    };
    const set = (h: Record<string, string>, body: object) => http.put(root + 'security').set(h).send({ reason: 'Chính sách', ...body });

    it('mặc định tắt: vào bằng mật khẩu, thêm người chỉ cần mật khẩu, ai đã bật vẫn phải nhập mã', async () => {
      const a = await plain('SUPER', 'a@example.com');
      expect((await http.get(root + 'me').set(a.h).expect(200)).body.twoFactorEnabled).toBe(false);
      expect((await http.get(root + 'security').set(a.h).expect(200)).body).toMatchObject({ require2fa: false, without2fa: 1 });
      const b = await registerShop(http, 'B', 'b@example.com');
      await adminSql('UPDATE users SET email_verified_at=now() WHERE id=$1', [b.userId]);
      const add = { email: b.email, reason: 'Thêm' };
      await http.post(root + 'staff').set(a.h).send({ ...add, password: 'sai-mat-khau' }).expect(400);
      await http.post(root + 'staff').set(a.h).send({ ...add, password: a.password }).expect(201);
      const c = await op('ADMIN');
      const r = await http.post(root + 'auth/login').send({ email: c.email, password: c.password }).expect(401);
      expect(r.body.code).toBe('OTP_REQUIRED');
      await http.post('/v1/auth/2fa/disable').set(c.portal).send({ password: c.password, code: c.codes[0] }).expect(200);
    });

    it('người chưa có 2 lớp không bật được; bật thì chặn ngay người chưa có, giữ người đã có, tắt lại thì vào được', async () => {
      const p = await plain('SUPER', 'p@example.com');
      const own = await set(p.h, { require2fa: true, password: p.password }).expect(422);
      expect(own.body.code).toBe('STAFF_NOT_READY');
      const a = await op('SUPER');
      await set(a.h, { require2fa: true, password: a.password }).expect(400);
      await set(a.h, { require2fa: true, password: a.password, otp: a.codes.shift() }).expect(200);
      await http.get(root + 'me').set(p.h).expect(401);
      await refresh(p.refreshToken).expect(401);
      expect((await p.signIn().expect(403)).body.code).toBe('STAFF_2FA_REQUIRED');
      await http.get(root + 'me').set(a.h).expect(200);
      await set(a.h, { require2fa: false, password: a.password, otp: a.codes.shift() }).expect(200);
      await p.signIn().expect(200);
      const log = (await http.get(root + 'audit').query({ action: 'security.require_2fa', actorId: a.userId }).set(a.h).expect(200)).body.items;
      expect(log.map((x: any) => x.after)).toEqual([{ require2fa: false }, { require2fa: true }]);
    });

    it('ADMIN không đổi được, saas_app không ghi thẳng được', async () => {
      const a = await op('ADMIN');
      await set(a.h, { require2fa: false, password: a.password }).expect(403);
      const c = await appRoleClient();
      try {
        for (const sql of ['UPDATE platform_settings SET require_2fa=false', 'DELETE FROM platform_settings', 'INSERT INTO platform_settings DEFAULT VALUES'])
          await expect(c.query(sql)).rejects.toMatchObject({ code: '42501' });
      } finally { await c.end(); }
    });
  });

  it('Admin dùng chung giới hạn đăng nhập với Portal', async () => {
    const limited = await createTestApp({ limits: { loginPerIp: 2 } });
    try {
      const client = request(limited.getHttpServer());
      const s = await registerShop(client);
      const body = { email: s.email, password: s.password + 'x' };
      await client.post(root + 'auth/login').send(body).expect(401);
      await client.post('/v1/auth/login').send(body).expect(401);
      await client.post(root + 'auth/login').send(body).expect(429);
    } finally { await limited.close(); }
  });
});
