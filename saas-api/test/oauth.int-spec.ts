import type { NestExpressApplication } from '@nestjs/platform-express';
import { generateKeyPairSync, sign } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { AccountService } from '../src/auth/account.service';
import { totpNow } from '../src/auth/totp';
import { TEST_DB_ADMIN_URL, TestClock, createTestApp, registerShop, resetDb } from './helpers';

const GOOGLE = { clientId: 'google-client', clientSecret: 'google-secret' };
const FACEBOOK = { clientId: '1234567890', clientSecret: 'facebook-secret' };
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');

/** Nhà cung cấp giả: không gọi mạng thật. Ghi lại request để kiểm bí mật và PKCE. */
class FakeProvider {
  calls: { url: string; body: URLSearchParams | null }[] = [];
  google: Record<string, unknown> = {};
  facebook: Record<string, unknown> = {};
  nonce = '';
  signWith = privateKey;
  claims: Record<string, unknown> = {};
  down = false;

  fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    this.calls.push({ url, body: init?.body instanceof URLSearchParams ? init.body : null });
    if (this.down) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    if (url.startsWith('https://www.googleapis.com/oauth2/v3/certs')) return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] });
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const now = Math.floor(Date.now() / 1000);
      const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: 'https://accounts.google.com', aud: GOOGLE.clientId, iat: now, exp: now + 3600, nonce: this.nonce, ...this.google, ...this.claims })}`;
      return Response.json({ id_token: `${body}.${sign('RSA-SHA256', Buffer.from(body), this.signWith).toString('base64url')}` });
    }
    if (url.includes('/oauth/access_token')) return Response.json({ access_token: 'fb-token' });
    if (url.includes('/me?')) return Response.json(this.facebook);
    throw new Error(`URL lạ: ${url}`);
  }) as typeof fetch;
}

async function sql(q: string, args: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return (await c.query(q, args)).rows;
  } finally {
    await c.end();
  }
}

describe('Đăng nhập bằng Google, Facebook (S279)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();
  let fake: FakeProvider;

  beforeAll(async () => {
    fake = new FakeProvider();
    app = await createTestApp({ clock, mailer, platformSmtp: true, oauth: { providers: { google: GOOGLE, facebook: FACEBOOK }, fetchFn: ((...a: Parameters<typeof fetch>) => fake.fetch(...a)) as typeof fetch } });
    http = request(app.getHttpServer());
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    await resetDb();
    await sql('DELETE FROM oauth_flows');
    fake = new FakeProvider();
    mailer.sent.length = 0;
  });

  type P = 'google' | 'facebook';
  const go = async (provider: P, extra: Record<string, unknown> = {}) => {
    const r = await http.post('/v1/auth/oauth/start').send({ provider, ...extra }).expect(200);
    const q = new URL(r.body.url).searchParams;
    fake.nonce = q.get('nonce') ?? '';
    return { flow: r.body.flow as string, state: q.get('state')!, q };
  };
  const back = (provider: P, s: { flow: string; state: string }) => http.post('/v1/auth/oauth/callback').send({ provider, flow: s.flow, state: s.state, code: 'ma-tu-nha-cung-cap' });
  const via = async (provider: P, extra?: Record<string, unknown>) => {
    const s = await go(provider, extra);
    return { ...s, r: await back(provider, s) };
  };
  const gmail = (email = 'chu@gmail.com', sub = 'g-1') => ({ sub, email, email_verified: true, name: 'Chủ Tiệm' });
  const signupGoogle = async (email = 'chu@gmail.com', sub = 'g-1', shopName = 'Tiệm Google') => {
    fake.google = gmail(email, sub);
    const { flow, r } = await via('google');
    expect(r.body).toEqual({ status: 'signup' });
    return http.post('/v1/auth/oauth/signup').send({ flow, name: 'Chủ Tiệm', shopName });
  };
  const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

  it.each(['google', 'facebook'] as const)('khóa tài khoản đã nối %s thì không cấp phiên', async (provider) => {
    const s = await registerShop(http);
    fake.google = gmail(s.email, '99');
    fake.facebook = { id: '99', name: 'Lan' };
    await sql("INSERT INTO user_identities(id,user_id,provider,subject) VALUES(gen_random_uuid(),$1,$2,'99')", [s.userId, provider]);
    await sql("UPDATE users SET disabled_at=now() WHERE id=$1", [s.userId]);
    const { r } = await via(provider);
    expect([r.status, r.body.code]).toEqual([403, 'ACCOUNT_DISABLED']);
    expect((await sql('SELECT id FROM auth_sessions WHERE user_id=$1', [s.userId]))).toHaveLength(1);
  });

  describe('bắt đầu', () => {
    it('chỉ báo nhà cung cấp đã có khóa; URL có state, nonce, PKCE và redirect về Portal cấu hình', async () => {
      expect((await http.get('/v1/auth/oauth/providers').expect(200)).body).toEqual({ providers: ['google', 'facebook'] });
      const { q, flow } = await go('google');
      expect(q.get('redirect_uri')).toBe('http://portal.test/api/auth/oauth/callback/google');
      expect(q.get('code_challenge_method')).toBe('S256');
      expect(q.get('state')).not.toBe(flow);
      expect(JSON.stringify(await sql('SELECT * FROM oauth_flows'))).not.toContain(flow);
    });

    it('từ chối nhà cung cấp chưa bật và nhà cung cấp lạ', async () => {
      const bare = await createTestApp();
      const h = request(bare.getHttpServer());
      expect((await h.get('/v1/auth/oauth/providers')).body.providers).toEqual([]);
      expect((await h.post('/v1/auth/oauth/start').send({ provider: 'google' })).body.code).toBe('PROVIDER_DISABLED');
      expect((await h.post('/v1/auth/oauth/start').send({ provider: 'apple' })).status).toBe(400);
      await bare.close();
    });

    it('nơi quay về chỉ nhận trang tạo cửa hàng của mẫu', async () => {
      fake.google = gmail();
      for (const [next, want] of [['https://evil.test', null], ['//evil.test', null], ['/mau/spa/tao', '/mau/spa/tao'], ['/kho-mau/spa/tao', '/kho-mau/spa/tao'], ['/kho-mau?doi=1', '/kho-mau?doi=1'], ['/kho-mau?doi=2', null]] as const) {
        const { flow } = await via('google', { next });
        expect((await http.post('/v1/auth/oauth/pending').send({ flow })).body.next).toBe(want);
      }
    });
  });

  describe('người mới', () => {
    it('Google: tạo tài khoản và cửa hàng, email đã xác minh, lần sau vào thẳng', async () => {
      const r = await signupGoogle();
      expect(r.status).toBe(201);
      expect(r.body).toMatchObject({ status: 'session', user: { email: 'chu@gmail.com' }, merchants: [{ name: 'Tiệm Google', role: 'OWNER' }] });
      const me = await http.get('/v1/auth/me').set(bearer(r.body.accessToken)).expect(200);
      expect(me.body.user.emailVerified).toBe(true);
      fake.google = { ...gmail('doi-email@gmail.com'), sub: 'g-1' };
      const again = await via('google');
      expect(again.r.body).toMatchObject({ status: 'session', user: { id: r.body.user.id, email: 'chu@gmail.com' } });
      expect(fake.calls.find((c) => c.url.includes('/token'))!.body!.get('code_verifier')).toHaveLength(43);
    });

    it('Facebook không có email: phải nhập email, email chưa được coi là đã xác minh và có thư xác minh', async () => {
      fake.facebook = { id: '99', name: 'Chị Lan' };
      const { flow, r } = await via('facebook');
      expect(r.body.status).toBe('signup');
      const body = { flow, name: 'Chị Lan', shopName: 'Tiệm Lan' };
      const miss = await http.post('/v1/auth/oauth/signup').send(body);
      expect(miss.status).toBe(400);
      expect(miss.body.issues[0].path).toEqual(['email']);
      const ok = await http.post('/v1/auth/oauth/signup').send({ ...body, email: 'Lan@Example.com' }).expect(201);
      expect(ok.body.user.email).toBe('lan@example.com');
      expect((await http.get('/v1/auth/me').set(bearer(ok.body.accessToken))).body.user.emailVerified).toBe(false);
      expect(mailer.sent.some((m) => m.message.subject.includes('Xác minh email'))).toBe(true);
    });

    it('email tự nhập trùng tài khoản đã có: 409, sửa email rồi gửi lại được', async () => {
      await registerShop(http, 'Shop cũ', 'cu@example.com');
      fake.facebook = { id: '99', name: 'Lan' };
      const { flow } = await via('facebook');
      const body = { flow, name: 'Lan', shopName: 'Tiệm Lan' };
      expect((await http.post('/v1/auth/oauth/signup').send({ ...body, email: 'cu@example.com' })).body.code).toBe('EMAIL_TAKEN');
      await http.post('/v1/auth/oauth/signup').send({ ...body, email: 'moi@example.com' }).expect(201);
      expect((await http.post('/v1/auth/oauth/signup').send({ ...body, email: 'nua@example.com' })).body.code).toBe('OAUTH_EXPIRED');
    });

    it('email do Google trả không thay được bằng email tự gửi', async () => {
      fake.google = gmail();
      const { flow } = await via('google');
      const r = await http.post('/v1/auth/oauth/signup').send({ flow, name: 'A', shopName: 'B', email: 'nan-nhan@example.com' }).expect(201);
      expect(r.body.user.email).toBe('chu@gmail.com');
    });

    it('Google dùng email nơi khác (không phải Gmail, Workspace): vẫn phải xác minh email', async () => {
      const r = await signupGoogle('chu@congty.vn');
      expect((await http.get('/v1/auth/me').set(bearer(r.body.accessToken))).body.user.emailVerified).toBe(false);
    });
  });

  describe('email trùng tài khoản đã có', () => {
    it('Gmail + email Portal đã xác minh: tự nối và gửi thư báo, mật khẩu cũ vẫn dùng được', async () => {
      const s = await registerShop(http, 'Shop cũ', 'chu@gmail.com');
      fake.google = gmail();
      const { r } = await via('google');
      expect(r.body).toMatchObject({ status: 'session', user: { id: s.userId }, merchants: [{ id: s.merchantId }] });
      expect(mailer.sent.some((m) => m.message.subject.includes('Đã nối đăng nhập bằng Google'))).toBe(true);
      await http.post('/v1/auth/login').send({ email: s.email, password: s.password }).expect(200);
    });

    it('email Portal chưa xác minh: không tự nối, sai mật khẩu không vào được', async () => {
      const s = await registerShop(http, 'Kẻ đăng ký trước', 'chu@gmail.com', undefined, { verified: false });
      fake.google = gmail();
      const { flow, r } = await via('google');
      expect(r.body).toEqual({ status: 'password' });
      expect((await http.post('/v1/auth/oauth/confirm').send({ flow, password: 'sai-mat-khau' })).body.code).toBe('INVALID_CREDENTIALS');
      expect(await sql('SELECT 1 FROM user_identities')).toHaveLength(0);
      await http.post('/v1/auth/oauth/confirm').send({ flow, password: s.password }).expect(200);
      expect(await sql('SELECT user_id FROM user_identities')).toEqual([{ user_id: s.userId }]);
    });

    it('Facebook luôn hỏi mật khẩu, kể cả khi email Portal đã xác minh', async () => {
      const s = await registerShop(http, 'Shop cũ', 'chu@gmail.com');
      fake.facebook = { id: '99', name: 'Lan', email: 'chu@gmail.com' };
      const { flow, r } = await via('facebook');
      expect(r.body).toEqual({ status: 'password' });
      const ok = await http.post('/v1/auth/oauth/confirm').send({ flow, password: s.password }).expect(200);
      expect(ok.body).toMatchObject({ status: 'session', user: { id: s.userId } });
      expect((await http.post('/v1/auth/oauth/confirm').send({ flow, password: s.password })).body.code).toBe('OAUTH_EXPIRED');
      expect((await via('facebook')).r.body.status).toBe('session');
    });

    it('đặt lại mật khẩu khi email chưa xác minh: gỡ Facebook của người khai hộ email', async () => {
      fake.facebook = { id: '666', name: 'Kẻ gian' };
      const { flow } = await via('facebook');
      await http.post('/v1/auth/oauth/signup').send({ flow, name: 'X', shopName: 'Y', email: 'nan-nhan@example.com' }).expect(201);
      mailer.sent.length = 0;
      await http.post('/v1/auth/password/forgot').send({ email: 'nan-nhan@example.com' }).expect(202);
      await app.get(AccountService).idle();
      const token = /token=([\w-]+)/.exec(mailer.sent[0]!.message.text)![1];
      await http.post('/v1/auth/password/reset').send({ token, password: 'mat-khau-moi-123' }).expect(200);
      expect((await via('facebook')).r.body.status).toBe('signup');
    });
  });

  describe('chống giả mạo', () => {
    it('state sai, flow của trình duyệt khác, hoặc dùng lại lượt cũ đều bị từ chối', async () => {
      fake.google = gmail();
      const mine = await go('google');
      const other = await go('google');
      fake.nonce = mine.q.get('nonce')!;
      expect((await back('google', { flow: mine.flow, state: other.state })).body.code).toBe('OAUTH_EXPIRED');
      expect((await back('facebook', mine)).body.code).toBe('OAUTH_EXPIRED');
      expect((await back('google', mine)).body.status).toBe('signup');
      expect((await back('google', mine)).body.code).toBe('OAUTH_EXPIRED');
    });

    it('lượt quá 10 phút thì hết hạn và bị dọn ở lượt sau', async () => {
      const s = await go('google');
      clock.advance(11 * 60_000);
      expect((await back('google', s)).body.code).toBe('OAUTH_EXPIRED');
      await go('google');
      expect(await sql('SELECT 1 FROM oauth_flows')).toHaveLength(1);
      clock.advance(-11 * 60_000);
    });

    const bads: [string, (f: FakeProvider) => void][] = [
      ['chữ ký của khóa khác', (f) => (f.signWith = stranger.privateKey)],
      ['ứng dụng khác', (f) => (f.claims = { aud: 'app-khac' })],
      ['nơi phát hành khác', (f) => (f.claims = { iss: 'https://evil.test' })],
      ['nonce khác', (f) => (f.claims = { nonce: 'x' })],
      ['đã hết hạn', (f) => (f.claims = { exp: 1000 })],
      ['nhà cung cấp trả lỗi', (f) => (f.down = true)],
    ];
    it.each(bads)('id_token sai (%s): 502, không tạo phiên', async (_n, breakIt) => {
      await signupGoogle();
      fake.google = gmail();
      breakIt(fake);
      const before = await sql('SELECT count(*)::int AS n FROM auth_sessions');
      const { r } = await via('google');
      expect([r.status, r.body.code]).toEqual([502, 'OAUTH_FAILED']);
      expect(JSON.stringify(r.body)).not.toContain('secret');
      expect(await sql('SELECT count(*)::int AS n FROM auth_sessions')).toEqual(before);
    });

    it('chưa tới bước nào thì không gọi được bước đó', async () => {
      const { flow } = await go('google');
      for (const [path, body] of [['pending', {}], ['otp', { otp: '123456' }], ['confirm', { password: 'x' }], ['signup', { name: 'a', shopName: 'b' }]] as const) {
        expect((await http.post(`/v1/auth/oauth/${path}`).send({ flow, ...body })).body.code).toBe('OAUTH_EXPIRED');
      }
    });
  });

  describe('xác thực 2 lớp', () => {
    it('Google không bỏ qua 2FA: phải nhập mã, mã sai không vào, chỉ nối sau khi mã đúng', async () => {
      const s = await registerShop(http, 'Shop cũ', 'chu@gmail.com');
      const { secret } = (await http.post('/v1/auth/2fa/setup').set(s.h).expect(200)).body;
      await http.post('/v1/auth/2fa/enable').set(s.h).send({ password: s.password, code: totpNow(secret, Math.floor(clock.now().getTime() / 1000)) }).expect(200);
      fake.google = gmail();
      const { flow, r } = await via('google');
      expect(r.body).toEqual({ status: 'otp' });
      expect(await sql('SELECT 1 FROM user_identities')).toHaveLength(0);
      expect((await http.post('/v1/auth/oauth/otp').send({ flow, otp: '000000' })).body.code).toBe('INVALID_OTP');
      clock.advance(30_000);
      const ok = await http.post('/v1/auth/oauth/otp').send({ flow, otp: totpNow(secret, Math.floor(clock.now().getTime() / 1000)) }).expect(200);
      expect(ok.body).toMatchObject({ status: 'session', user: { id: s.userId } });
      expect(await sql('SELECT 1 FROM user_identities')).toHaveLength(1);
    });
  });

  describe('trang Cài đặt', () => {
    const linkAs = async (h: Record<string, string>, provider: P, password?: string) => {
      const r = await http.post('/v1/auth/oauth/link').set(h).send({ provider, ...(password ? { password } : {}) });
      if (r.status !== 200) return r;
      const q = new URL(r.body.url).searchParams;
      fake.nonce = q.get('nonce') ?? '';
      return back(provider, { flow: r.body.flow, state: q.get('state')! });
    };

    it('nối cần mật khẩu; nối xong đăng nhập được; gỡ xong thì không', async () => {
      const s = await registerShop(http);
      fake.facebook = { id: '99', name: 'Lan' };
      expect((await linkAs(s.h, 'facebook')).status).toBe(400);
      expect((await linkAs(s.h, 'facebook', 'sai')).body.code).toBe('WRONG_PASSWORD');
      expect((await linkAs(s.h, 'facebook', s.password)).body).toEqual({ status: 'linked', provider: 'facebook' });
      expect((await via('facebook')).r.body.user.id).toBe(s.userId);
      const list = await http.get('/v1/auth/identities').set(s.h).expect(200);
      expect(list.body).toMatchObject({ hasPassword: true, providers: [{ provider: 'google', linked: false }, { provider: 'facebook', linked: true }] });
      await http.post('/v1/auth/identities/remove').set(s.h).send({ provider: 'facebook', password: s.password }).expect(200);
      expect((await via('facebook')).r.body.status).toBe('signup');
    });

    it('một tài khoản Facebook không nối được vào hai tài khoản Portal', async () => {
      const a = await registerShop(http, 'A');
      const b = await registerShop(http, 'B');
      fake.facebook = { id: '99', name: 'Lan' };
      await linkAs(a.h, 'facebook', a.password);
      expect((await linkAs(b.h, 'facebook', b.password)).body.code).toBe('IDENTITY_TAKEN');
      expect((await http.get('/v1/auth/identities').set(b.h)).body.providers[1]).toMatchObject({ linked: false, email: null });
      expect((await http.post('/v1/auth/identities/remove').set(b.h).send({ provider: 'facebook', password: b.password })).body.code).toBe('IDENTITY_NOT_FOUND');
      expect((await via('facebook')).r.body.user.id).toBe(a.userId);
    });

    it('đăng xuất trong lúc ở trang nhà cung cấp thì không nối', async () => {
      const s = await registerShop(http);
      const r = await http.post('/v1/auth/oauth/link').set(s.h).send({ provider: 'facebook', password: s.password }).expect(200);
      await http.post('/v1/auth/logout').set(s.h).expect(204);
      fake.facebook = { id: '99', name: 'Lan' };
      const cb = await back('facebook', { flow: r.body.flow, state: new URL(r.body.url).searchParams.get('state')! });
      expect(cb.body.code).toBe('INVALID_SESSION');
      expect(await sql('SELECT 1 FROM user_identities')).toHaveLength(0);
    });

    it('tài khoản chưa có mật khẩu: không gỡ được cách cuối, thao tác cần mật khẩu báo cách làm, đăng nhập mật khẩu báo lỗi chung', async () => {
      const r = (await signupGoogle()).body;
      const h = bearer(r.accessToken);
      expect((await http.post('/v1/auth/identities/remove').set(h).send({ provider: 'google' })).body.code).toBe('LAST_LOGIN_METHOD');
      const rm = await http.delete(`/v1/manage/shops/${r.merchants[0].id}`).set({ ...h, 'x-merchant-id': r.merchants[0].id }).send({ name: 'Tiệm Google', password: 'gi-do' });
      expect([rm.status, rm.body.code]).toEqual([400, 'PASSWORD_NOT_SET']);
      expect((await http.post('/v1/auth/login').send({ email: 'chu@gmail.com', password: 'bat-ky' })).body.code).toBe('INVALID_CREDENTIALS');
    });

    it('cần đăng nhập', async () => {
      await http.post('/v1/auth/oauth/link').send({ provider: 'google' }).expect(401);
      await http.get('/v1/auth/identities').expect(401);
      await http.post('/v1/auth/identities/remove').send({ provider: 'google' }).expect(401);
    });
  });

  it('chéo tenant: người vào bằng Google chỉ thấy cửa hàng của mình', async () => {
    const victim = await registerShop(http, 'Shop nạn nhân');
    const g = (await signupGoogle('la@gmail.com', 'g-9')).body;
    expect(g.merchants.map((m: { id: string }) => m.id)).not.toContain(victim.merchantId);
    for (const path of ['/v1/manage/orders', '/v1/manage/members', '/v1/manage/content/product']) {
      const r = await http.get(path).set({ ...bearer(g.accessToken), 'x-merchant-id': victim.merchantId });
      expect([path, r.status, r.body.code]).toEqual([path, 403, 'NOT_A_MEMBER']);
    }
  });

  describe('Ghi nhớ tài khoản', () => {
    const ttlHours = async (id: string) => {
      const [r] = await sql('SELECT remember, expires_at FROM auth_sessions WHERE id = $1', [id]);
      return [r.remember, Math.round((r.expires_at.getTime() - clock.now().getTime()) / 3600_000)];
    };

    it('có ghi nhớ: 7 ngày; không ghi nhớ: 12 giờ, và giữ nguyên sau khi làm mới token', async () => {
      const s = await registerShop(http);
      const login = { email: s.email, password: s.password };
      const long = (await http.post('/v1/auth/login').send({ ...login, remember: true }).expect(200)).body;
      expect(long).toMatchObject({ remember: true, refreshExpiresIn: 7 * 24 * 3600 });
      expect(await ttlHours(long.sessionId)).toEqual([true, 168]);
      const short = (await http.post('/v1/auth/login').send({ ...login, remember: false }).expect(200)).body;
      expect(await ttlHours(short.sessionId)).toEqual([false, 12]);
      const next = (await http.post('/v1/auth/refresh').send({ refreshToken: short.refreshToken }).expect(200)).body;
      expect(next).toMatchObject({ remember: false, refreshExpiresIn: 12 * 3600 });
      expect(await ttlHours(next.sessionId)).toEqual([false, 12]);
      clock.advance(13 * 3600_000);
      await http.post('/v1/auth/refresh').send({ refreshToken: next.refreshToken }).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: long.refreshToken }).expect(200);
      clock.advance(-13 * 3600_000);
    });

    it('lựa chọn đi theo cả lượt đăng nhập bằng Google', async () => {
      await signupGoogle();
      fake.google = gmail();
      expect((await via('google', { remember: false })).r.body.remember).toBe(false);
      expect((await via('google')).r.body.remember).toBe(true);
    });
  });
});
