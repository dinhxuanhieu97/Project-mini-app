import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TestClock, addMember, createTestApp, registerShop, resetDb, setMerchantStatus, TEST_LOOSE_LIMITS } from './helpers';

describe('QR xem thử bản nháp', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ clock, limits: TEST_LOOSE_LIMITS });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const token = async (s: Awaited<ReturnType<typeof registerShop>>) =>
    (await http.post(`/v1/manage/apps/${s.appId}/preview-token`).set(s.h).expect(200)).body as { token: string; expiresAt: string };

  const createContent = async (s: Awaited<ReturnType<typeof registerShop>>, visible = true) => {
    const product = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Kem dưỡng', visible, data: { price: 25000 } }).expect(201)).body;
    const post = (await http.post('/v1/manage/content/post').set(s.h).send({ title: 'Tin của tiệm', visible, data: { publishedAt: '2026-12-14', body: 'Nội dung của tiệm' } }).expect(201)).body;
    return { product: product.id as string, post: post.id as string };
  };

  const paths = (ids: Awaited<ReturnType<typeof createContent>>) => ['/content', `/products/${ids.product}`, `/posts/${ids.post}`];
  const get = (path: string, merchantId: string, preview?: string) =>
    http.get(`/v1/public${path}`).query({ merchantId, ...(preview === undefined ? {} : { preview }) });

  it('mã cửa hàng A không đọc được nội dung B kể cả B đã xuất bản', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    const ids = await createContent(b);
    await http.post(`/v1/manage/apps/${b.appId}/releases`).set(b.h).expect(201);
    const { token: code } = await token(a);
    for (const path of paths(ids)) {
      const r = await get(path, b.merchantId, code).expect(401).expect('Cache-Control', 'no-store');
      expect(r.body).toMatchObject({ code: 'PREVIEW_EXPIRED' });
      expect(JSON.stringify(r.body)).not.toContain(ids.product);
      expect(JSON.stringify(r.body)).not.toContain(ids.post);
      await get(path, b.merchantId).expect(200);
    }
    for (const path of paths(ids).slice(1)) await get(path, a.merchantId, code).expect(404);
  });

  it('mã đúng cho xem phần đang hiển thị trước khi xuất bản', async () => {
    const s = await registerShop(http);
    const ids = await createContent(s);
    const hidden = await createContent(s, false);
    await http.put('/v1/manage/profile').set(s.h).send({ phone: '0901234567' }).expect(200);
    const { token: code } = await token(s);
    for (const path of paths(ids)) await get(path, s.merchantId).expect(404);
    const content = await get('/content', s.merchantId, code).expect(200).expect('Cache-Control', 'no-store');
    expect(content.body.profile.phone).toBe('0901234567');
    expect(content.body.products.map((p: { id: string }) => p.id)).toEqual([ids.product]);
    expect(content.body.news.map((p: { id: string }) => p.id)).toEqual([ids.post]);
    expect((await get(`/products/${ids.product}`, s.merchantId, code).expect(200).expect('Cache-Control', 'no-store')).body.name).toBe('Kem dưỡng');
    expect((await get(`/posts/${ids.post}`, s.merchantId, code).expect(200).expect('Cache-Control', 'no-store')).body.body).toBe('Nội dung của tiệm');
    for (const path of paths(hidden).slice(1)) await get(path, s.merchantId, code).expect(404);
  });

  it('từ chối mã rỗng, bị sửa, hết hạn và cửa hàng bị khóa', async () => {
    const s = await registerShop(http);
    const ids = await createContent(s);
    const { token: code } = await token(s);
    await setMerchantStatus(s.merchantId, 'suspended');
    for (const path of paths(ids)) await get(path, s.merchantId, code).expect(404).expect('Cache-Control', 'no-store');
    await setMerchantStatus(s.merchantId, 'active');
    for (const path of paths(ids)) {
      for (const invalid of ['', 'rac', 'x' + code]) {
        expect((await get(path, s.merchantId, invalid).expect(401).expect('Cache-Control', 'no-store')).body.code).toBe('PREVIEW_EXPIRED');
      }
    }
    clock.advance(31 * 60_000);
    for (const path of paths(ids)) {
      expect((await get(path, s.merchantId, code).expect(401).expect('Cache-Control', 'no-store')).body.code).toBe('PREVIEW_EXPIRED');
    }
  });

  it('mã xem thử không mở quyền tạo đơn hoặc lịch cho cửa hàng chưa xuất bản', async () => {
    const s = await registerShop(http);
    const { token: code } = await token(s);
    const query = { merchantId: s.merchantId, preview: code };
    const customer = { name: 'Nguyễn An', phone: '0912345678' };
    await http.post('/v1/public/orders').query(query).send({
      clientRef: randomUUID(), items: [{ productId: randomUUID(), quantity: 1 }],
      customer: { ...customer, address: '12 Lê Lợi' }, expectedTotal: 25000,
    }).expect(404);
    await http.post('/v1/public/bookings').query(query).send({
      clientRef: randomUUID(), serviceId: randomUUID(), date: '2026-12-20', time: '09:00', customer,
    }).expect(404);
  });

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
