import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TestClock, addMember, createTestApp, registerShop, resetDb } from './helpers';

describe('QR xem thử bản nháp', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ clock });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const token = async (s: Awaited<ReturnType<typeof registerShop>>) =>
    (await http.post(`/v1/manage/apps/${s.appId}/preview-token`).set(s.h).expect(200)).body as { token: string; expiresAt: string };

  it('shop chưa xuất bản: không có mã thì 404, có mã thì thấy bản nháp, đánh dấu preview', async () => {
    const s = await registerShop(http, 'Luna Spa');
    await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId }).expect(404);
    const t = await token(s);
    const r = await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId, preview: t.token }).expect(200);
    expect(r.body.preview).toBe(true);
    expect(r.body.merchant.id).toBe(s.merchantId);
    expect(r.body.config).toBeDefined();
  });

  it('đã xuất bản: bản chính thức không đổi, bản nháp chỉ qua mã', async () => {
    const s = await registerShop(http, 'Luna Spa');
    await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
    const live = await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId }).expect(200);
    expect(live.body.preview).toBeUndefined();
    const t = await token(s);
    const prev = await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId, preview: t.token }).expect(200);
    expect(prev.body.preview).toBe(true);
  });

  it('hết hạn, mã rác, mã của shop khác đều bị từ chối 401 PREVIEW_EXPIRED', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    const t = await token(a);
    const get = (merchantId: string, preview: string) => http.get('/v1/public/miniapp-launch').query({ merchantId, preview });
    expect((await get(b.merchantId, t.token).expect(401)).body.code).toBe('PREVIEW_EXPIRED');
    expect((await get(a.merchantId, 'rac').expect(401)).body.code).toBe('PREVIEW_EXPIRED');
    expect((await get(a.merchantId, '').expect(401)).body.code).toBe('PREVIEW_EXPIRED');
    await get(a.merchantId, t.token).expect(200);
    clock.advance(31 * 60_000);
    expect((await get(a.merchantId, t.token).expect(401)).body.code).toBe('PREVIEW_EXPIRED');
  });

  it('chỉ OWNER/ADMIN tạo mã; app của shop khác thì 404; không đăng nhập thì 401', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    await http.post(`/v1/manage/apps/${b.appId}/preview-token`).set(a.h).expect(404);
    await http.post(`/v1/manage/apps/${a.appId}/preview-token`).expect(401);
    const staff = await registerShop(http);
    await addMember(a.merchantId, staff.userId, 'STAFF');
    await http.post(`/v1/manage/apps/${a.appId}/preview-token`).set({ ...staff.h, 'x-merchant-id': a.merchantId }).expect(403);
  });
});
