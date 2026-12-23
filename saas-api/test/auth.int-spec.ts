import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { signJwt } from '../src/auth/jwt';
import { TEST_JWT_SECRET, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, setMerchantStatus, publishDraft } from './helpers';

describe('Đăng nhập chủ shop', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const PW = 'mat-khau-du-dai-1';

  beforeAll(async () => {
    app = await createTestApp({ clock });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

  describe('Đăng ký', () => {
    it('tạo tài khoản + shop (OWNER) + Mini App + bản nháp; chuẩn hóa email; không trả mật khẩu', async () => {
      const r = await http
        .post('/v1/auth/register')
        .send({ email: '  Chu.Shop@Example.COM ', password: PW, name: 'Hiếu', shopName: 'Luna Spa' })
        .expect(201);
      expect(r.body.user).toEqual({ id: expect.any(String), email: 'chu.shop@example.com', name: 'Hiếu', locale: 'vi' });
      expect(r.body.merchants).toEqual([{ id: expect.any(String), name: 'Luna Spa', role: 'OWNER', appId: expect.any(String) }]);
      expect(r.body).toMatchObject({ accessToken: expect.any(String), refreshToken: expect.any(String), expiresIn: 900 });
      expect(JSON.stringify(r.body)).not.toMatch(/password|scrypt/i);

      const m = r.body.merchants[0];
      const d = await http
        .get(`/v1/manage/apps/${m.appId}/draft`)
        .set({ ...bearer(r.body.accessToken), 'x-merchant-id': m.id })
        .expect(200);
      expect(d.body.config.pages.home.blocks[0].props.title).toBe('Luna Spa');
    });

    it('email trùng (khác hoa thường) → 409; không tạo shop thừa', async () => {
      await registerShop(http, 'A', 'a@example.com');
      const r = await http.post('/v1/auth/register').send({ email: 'A@example.com', password: PW, name: 'x', shopName: 'B' }).expect(409);
      expect(r.body.code).toBe('EMAIL_TAKEN');
      const c = await appRoleClient();
      try {
        // Không có ngữ cảnh → RLS ẩn hết; dùng kết quả đăng nhập để đếm shop của a@.
        const login = await http.post('/v1/auth/login').send({ email: 'a@example.com', password: PW }).expect(200);
        expect(login.body.merchants).toHaveLength(1);
      } finally {
        await c.end();
      }
    });

    it('dữ liệu sai → 400 có đường dẫn lỗi; mật khẩu ngắn bị từ chối; trường lạ bị từ chối', async () => {
      const r = await http.post('/v1/auth/register').send({ email: 'x', password: '123', name: '', shopName: 'S' }).expect(400);
      const paths = r.body.issues.map((i: any) => i.path.join('.'));
      expect(paths).toEqual(expect.arrayContaining(['email', 'password', 'name']));
      await http.post('/v1/auth/register').send({ email: 'ok@example.com', password: PW, name: 'n', shopName: 's', role: 'ADMIN' }).expect(400);
    });
  });

  describe('Đăng nhập', () => {
    it('me trả hạn mức cửa hàng: số shop đang làm chủ và mức gói (S226)', async () => {
      const s = await registerShop(http, 'Luna', 'quota@example.com');
      const r = await http.get('/v1/auth/me').set(s.h).expect(200);
      expect(r.body.shops).toEqual({ owned: 1, limit: 2 });
    });

    it('đúng mật khẩu → token + danh sách shop', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      const r = await http.post('/v1/auth/login').send({ email: 'L@EXAMPLE.com', password: PW }).expect(200);
      expect(r.body.merchants.map((m: any) => [m.name, m.role])).toEqual([['Luna', 'OWNER']]);
      await http.get('/v1/auth/me').set(bearer(r.body.accessToken)).expect(200);
    });

    it('sai mật khẩu và email không tồn tại trả cùng một lỗi', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      const a = await http.post('/v1/auth/login').send({ email: 'l@example.com', password: 'sai-mat-khau-1' }).expect(401);
      const b = await http.post('/v1/auth/login').send({ email: 'khong-co@example.com', password: 'sai-mat-khau-1' }).expect(401);
      expect(a.body).toEqual(b.body);
    });

    it('sai 20 lần (từ nhiều IP) → khóa cả tài khoản 15 phút, kể cả nhập đúng; hết hạn khóa thì vào được', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      for (let i = 0; i < 20; i++) {
        await http.post('/v1/auth/login').set('x-forwarded-for', `203.0.113.${i}`).send({ email: 'l@example.com', password: 'sai-mat-khau-1' }).expect(401);
      }
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: PW }).expect(401);
      clock.advance(14 * 60 * 1000);
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: PW }).expect(401);
      clock.advance(2 * 60 * 1000);
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: PW }).expect(200);
    });

    it('đăng nhập đúng xóa bộ đếm sai', async () => {
      await registerShop(http, 'Luna', 'l@example.com');
      for (let i = 0; i < 4; i++) await http.post('/v1/auth/login').send({ email: 'l@example.com', password: 'sai-mat-khau-1' }).expect(401);
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: PW }).expect(200);
      for (let i = 0; i < 4; i++) await http.post('/v1/auth/login').send({ email: 'l@example.com', password: 'sai-mat-khau-1' }).expect(401);
      await http.post('/v1/auth/login').send({ email: 'l@example.com', password: PW }).expect(200);
    });
  });

  describe('Access token và phiên', () => {
    it('thiếu, sai định dạng, sai chữ ký, hết hạn → 401', async () => {
      const s = await registerShop(http);
      await http.get('/v1/auth/me').expect(401);
      await http.get('/v1/auth/me').set({ authorization: s.accessToken }).expect(401);
      const forged = signJwt({ sub: s.userId, sid: 'x', iat: 1, exp: 9_999_999_999 }, 'another-secret-also-32-characters-long');
      await http.get('/v1/auth/me').set(bearer(forged)).expect(401);
      clock.advance(16 * 60 * 1000);
      await http.get('/v1/auth/me').set(bearer(s.accessToken)).expect(401);
    });

    it('token ký đúng nhưng phiên không tồn tại → 401', async () => {
      const s = await registerShop(http);
      const now = Math.floor(clock.now().getTime() / 1000);
      const t = signJwt({ sub: s.userId, sid: '01a237f8-0000-7000-8000-000000000000', iat: now, exp: now + 60 }, TEST_JWT_SECRET);
      await http.get('/v1/auth/me').set(bearer(t)).expect(401);
    });

    it('đăng xuất thu hồi ngay cả access token lẫn refresh token', async () => {
      const s = await registerShop(http);
      await http.post('/v1/auth/logout').set(bearer(s.accessToken)).expect(204);
      await http.get('/v1/auth/me').set(bearer(s.accessToken)).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    });
  });

  describe('Refresh token xoay vòng', () => {
    it('đổi được token mới; token cũ (access + refresh) hết hiệu lực', async () => {
      const s = await registerShop(http);
      const r = await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200);
      expect(r.body.refreshToken).not.toBe(s.refreshToken);
      await http.get('/v1/auth/me').set(bearer(r.body.accessToken)).expect(200);
      await http.get('/v1/auth/me').set(bearer(s.accessToken)).expect(401);
    });

    it('dùng lại refresh token cũ → thu hồi cả family (token mới nhất cũng mất hiệu lực)', async () => {
      const s = await registerShop(http);
      const r1 = await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200);
      const reuse = await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
      expect(reuse.body.code).toBe('REFRESH_REUSED');
      await http.get('/v1/auth/me').set(bearer(r1.body.accessToken)).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401);
    });

    it('sai bí mật (đúng id phiên) → 401 nhưng KHÔNG thu hồi phiên thật', async () => {
      const s = await registerShop(http);
      const [sid] = s.refreshToken.split('.');
      await http.post('/v1/auth/refresh').send({ refreshToken: `${sid}.doan-bua-bi-mat-sai` }).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(200);
    });

    it('refresh token hết hạn sau 30 ngày', async () => {
      const s = await registerShop(http);
      clock.advance(31 * 24 * 3600 * 1000);
      await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    });

    it('đầu vào rác → 400/401, không lỗi 500', async () => {
      await http.post('/v1/auth/refresh').send({}).expect(400);
      await http.post('/v1/auth/refresh').send({ refreshToken: 'khong-co-dau-cham-gi' }).expect(401);
      await http.post('/v1/auth/refresh').send({ refreshToken: "x'; DROP TABLE users;--.abc" }).expect(401);
    });
  });

  describe('Vai trò và ngữ cảnh shop', () => {
    it('thiếu x-merchant-id → 400', async () => {
      const s = await registerShop(http);
      const r = await http.get(`/v1/manage/apps/${s.appId}/draft`).set(bearer(s.accessToken)).expect(400);
      expect(r.body.code).toBe('MERCHANT_REQUIRED');
    });

    it('STAFF chỉ xem; không sửa nháp, phát hành, rollback', async () => {
      const owner = await registerShop(http, 'Luna');
      const staff = await registerShop(http, 'Shop riêng của staff');
      await addMember(owner.merchantId, staff.userId, 'STAFF');
      const h = { ...bearer(staff.accessToken), 'x-merchant-id': owner.merchantId };

      const d = await http.get(`/v1/manage/apps/${owner.appId}/draft`).set(h).expect(200);
      await http.get(`/v1/manage/apps/${owner.appId}/releases`).set(h).expect(200);
      const r = await http.put(`/v1/manage/apps/${owner.appId}/draft`).set(h).send({ revision: 1, config: d.body.config }).expect(403);
      expect(r.body.code).toBe('FORBIDDEN');
      await http.post(`/v1/manage/apps/${owner.appId}/releases`).set(h).expect(403);
      await http.post(`/v1/manage/apps/${owner.appId}/releases/1/rollback`).set(h).expect(403);
    });

    it('ADMIN sửa và phát hành được', async () => {
      const owner = await registerShop(http, 'Luna');
      const adm = await registerShop(http, 'Khác');
      await addMember(owner.merchantId, adm.userId, 'ADMIN');
      const h = { ...bearer(adm.accessToken), 'x-merchant-id': owner.merchantId };
      const d = await http.get(`/v1/manage/apps/${owner.appId}/draft`).set(h).expect(200);
      await http.put(`/v1/manage/apps/${owner.appId}/draft`).set(h).send({ revision: 1, config: d.body.config }).expect(200);
      await publishDraft(http, owner.appId, h);
    });

    it('shop bị tạm ngưng → 403 cho Manage API và Mini App không tải được', async () => {
      const s = await registerShop(http);
      await publishDraft(http, s.appId, s.h);
      await setMerchantStatus(s.merchantId, 'suspended');
      const r = await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(403);
      expect(r.body.code).toBe('MERCHANT_SUSPENDED');
      await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId }).expect(404);
    });
  });

  it('mật khẩu chỉ lưu dạng băm scrypt; refresh token chỉ lưu dạng băm', async () => {
    const s = await registerShop(http, 'Luna', 'h@example.com');
    const c = await appRoleClient();
    try {
      const u = await c.query('SELECT password_hash FROM users WHERE email = $1', ['h@example.com']);
      expect(u.rows[0].password_hash).toMatch(/^scrypt\$/);
      expect(u.rows[0].password_hash).not.toContain(PW);
      const secret = s.refreshToken.split('.')[1]!;
      const sess = await c.query('SELECT refresh_hash FROM auth_sessions WHERE user_id = $1', [s.userId]);
      expect(sess.rows[0].refresh_hash).not.toBe(secret);
    } finally {
      await c.end();
    }
  });
});
