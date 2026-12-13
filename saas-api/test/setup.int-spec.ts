import { NestExpressApplication } from '@nestjs/platform-express';
import type { SetupStatus } from '@saas/schema';
import request from 'supertest';
import { addMember, createTestApp, registerShop, resetDb, type Shop, unlimitedShops } from './helpers';

describe('Các bước bắt đầu của cửa hàng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await app.close();
  });

  const status = async (h: Record<string, string>) => (await http.get('/v1/manage/setup').set(h).expect(200)).body as SetupStatus;
  async function fromTemplate(owner: Shop, templateSlug: string) {
    const auth = { authorization: `Bearer ${owner.accessToken}` };
    await unlimitedShops(owner.userId);
    const made = (await http.post('/v1/manage/shops').set(auth).send({ shopName: 'Từ mẫu', templateSlug }).expect(201)).body;
    return { ...owner, merchantId: made.id as string, appId: made.appId as string, h: { ...auth, 'x-merchant-id': made.id as string } };
  }

  it('shop trống: chưa có gì để làm xong', async () => {
    const s = await registerShop(http);
    expect(await status(s.h)).toEqual({ services: 0, products: 0, sampleLeft: 0, published: false, bookingEnabled: false, bankAccount: false, emailEnabled: false, hidden: false });
    // Mục tự thêm không bị tính là mẫu.
    await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Serum', data: { price: 1000 } }).expect(201);
    expect(await status(s.h)).toMatchObject({ products: 1, sampleLeft: 0 });
  });

  it('shop từ mẫu: đếm mục mẫu còn lại và đổi trạng thái theo từng việc; shop khác không ảnh hưởng', async () => {
    const owner = await registerShop(http);
    const spa = await fromTemplate(owner, 'spa');
    const shopping = await fromTemplate(owner, 'fnb');
    // Spa: 4 dịch vụ + banner + ưu đãi. F&B: 4 món + 4 danh mục + banner + ưu đãi.
    expect(await status(spa.h)).toMatchObject({ services: 4, products: 0, sampleLeft: 6 });
    expect(await status(shopping.h)).toMatchObject({ services: 0, products: 4, sampleLeft: 10 });

    const [first, second] = (await http.get('/v1/manage/content/service').set(spa.h).expect(200)).body;
    const initialLeft = (await status(spa.h)).sampleLeft;
    const unchanged = await http.put(`/v1/manage/content/service/${first.id}`).set(spa.h).send({ title: first.title, data: first.data, imageId: first.imageId }).expect(200);
    expect((await status(spa.h)).sampleLeft).toBe(initialLeft);
    expect(unchanged.body.updatedAt).toBe(first.updatedAt);
    await http.put(`/v1/manage/content/service/${first.id}`).set(spa.h).send({ title: 'Gói của tôi', data: first.data, imageId: first.imageId }).expect(200);
    await http.delete(`/v1/manage/content/service/${second.id}`).set(spa.h).expect(204);
    await http.post('/v1/manage/content/service').set(spa.h).send({ title: 'Mới', data: { price: 1000 } }).expect(201);
    expect((await status(spa.h)).sampleLeft).toBe(4);

    await http.post(`/v1/manage/apps/${spa.appId}/releases`).set(spa.h).expect(201);
    await http
      .put('/v1/manage/bookings/settings')
      .set(spa.h)
      .send({ enabled: true, openDays: [1, 2, 3], openTime: '09:00', closeTime: '18:00', stepMinutes: 30, leadMinutes: 60, maxDaysAhead: 14, capacity: 1, reminderMinutes: 0, staff: [] })
      .expect(200);
    await http.put('/v1/manage/payments/account').set(spa.h).send({ bankCode: 'MBBank', accountNumber: '0000011111', accountName: 'SHOP THU', password: spa.password }).expect(200);
    expect(await status(spa.h)).toMatchObject({ published: true, bookingEnabled: true, bankAccount: true, emailEnabled: false });
    expect(await status(shopping.h)).toMatchObject({ sampleLeft: 10, published: false, bookingEnabled: false, bankAccount: false });
  });

  it('chỉ OWNER/ADMIN của đúng shop xem được', async () => {
    const mine = await registerShop(http);
    const other = await registerShop(http);
    await http.get('/v1/manage/setup').expect(401);
    await http.get('/v1/manage/setup').set({ ...other.h, 'x-merchant-id': mine.merchantId }).expect(403);
    await addMember(mine.merchantId, other.userId, 'STAFF');
    await http.get('/v1/manage/setup').set({ ...other.h, 'x-merchant-id': mine.merchantId }).expect(403);
    await http.put('/v1/manage/setup').set({ ...other.h, 'x-merchant-id': mine.merchantId }).send({ hidden: true }).expect(403);
  });

  it('lưu trạng thái ẩn theo shop và cho chủ shop hiện lại trên thiết bị khác', async () => {
    const one = await registerShop(http);
    const two = await registerShop(http);
    await http.put('/v1/manage/setup').set(one.h).send({ hidden: true }).expect(200, { hidden: true });
    expect(await status(one.h)).toMatchObject({ hidden: true });
    expect(await status(two.h)).toMatchObject({ hidden: false });
    await http.put('/v1/manage/setup').set(one.h).send({ hidden: false }).expect(200, { hidden: false });
    await http.put('/v1/manage/setup').set(one.h).send({ hidden: 'yes' }).expect(400);
  });
});
