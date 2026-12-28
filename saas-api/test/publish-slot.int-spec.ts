import { setMerchantStatus } from './helpers';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { addMember, createTestApp, registerShop, resetDb, unlimitedShops, publishDraft, type Shop } from './helpers';

/** S318: gói Miễn phí làm chủ 2 cửa hàng, chỉ 1 cửa hàng được xuất bản. */
describe('Chỉ một cửa hàng được xuất bản', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  async function twoShops() {
    const a = await registerShop(http, 'Shop A');
    const r = await http.post('/v1/manage/shops').set({ authorization: a.h.authorization }).send({ shopName: 'Shop B', templateSlug: 'spa' }).expect(201);
    const b: Shop = { ...a, merchantId: r.body.id, appId: r.body.appId, h: { ...a.h, 'x-merchant-id': r.body.id } };
    return { a, b };
  }
  const revision = async (s: Shop) => (await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(200)).body.revision;
  const publish = async (s: Shop, extra: object = {}, h = s.h) =>
    http.post(`/v1/manage/apps/${s.appId}/releases`).set(h).send({ revision: await revision(s), ...extra });
  const live = async (s: Shop) => (await http.get('/v1/public/content').query({ merchantId: s.merchantId })).status;

  it('A2: ghi nhận hành vi 033, mở lại sau khi xuất bản cửa hàng khác còn hai bản chạy', async () => {
    const { a, b } = await twoShops();
    await publishDraft(http, a.appId, a.h);
    await setMerchantStatus(a.merchantId, 'suspended');
    expect((await publish(b)).status).toBe(201);
    await setMerchantStatus(a.merchantId, 'active');
    expect([await live(a),await live(b)]).toEqual([200,200]);
  });

  it('xuất bản cửa hàng thứ hai phải xác nhận; xác nhận rồi thì cửa hàng kia về bản nháp', async () => {
    const { a, b } = await twoShops();
    await publishDraft(http, a.appId, a.h);
    const refused = await publish(b);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('PUBLISH_REPLACES_SHOP');
    expect(refused.body.message).toContain('Shop A');
    expect([await live(a), await live(b)]).toEqual([200, 404]);

    expect((await publish(b, { replaceOtherShop: true })).status).toBe(201);
    expect([await live(a), await live(b)]).toEqual([404, 200]);
    // Bản đang chạy của chính nó thì cập nhật bình thường.
    expect((await publish(b)).status).toBe(201);

    // Quay lại phiên bản cũ của A cũng là đưa A ra cho khách.
    const rollback = (body: object) => http.post(`/v1/manage/apps/${a.appId}/releases/1/rollback`).set(a.h).send(body);
    expect((await rollback({}).expect(409)).body.code).toBe('PUBLISH_REPLACES_SHOP');
    await rollback({ replaceOtherShop: true }).expect(200);
    expect([await live(a), await live(b)]).toEqual([200, 404]);
  });

  it('Quản trị của một cửa hàng không tắt được cửa hàng khác của chủ, và không biết tên', async () => {
    const { a, b } = await twoShops();
    await publishDraft(http, a.appId, a.h);
    const admin = await registerShop(http, 'Của người khác');
    await addMember(b.merchantId, admin.userId, 'ADMIN');
    const r = await publish(b, { replaceOtherShop: true }, { ...admin.h, 'x-merchant-id': b.merchantId });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('PUBLISH_LIMIT');
    expect(r.body.message).not.toContain('Shop A');
    expect([await live(a), await live(b)]).toEqual([200, 404]);
  });

  it('gói không giới hạn thì cả hai cùng xuất bản; cửa hàng của người khác không bị ảnh hưởng', async () => {
    const other = await registerShop(http, 'Người khác');
    await publishDraft(http, other.appId, other.h);
    const { a, b } = await twoShops();
    await publishDraft(http, a.appId, a.h);
    await unlimitedShops(a.userId);
    await publishDraft(http, b.appId, b.h);
    expect([await live(a), await live(b), await live(other)]).toEqual([200, 200, 200]);
  });

  it('khôi phục cửa hàng đã xóa khi cửa hàng khác đang xuất bản thì nó về bản nháp', async () => {
    const { a, b } = await twoShops();
    await publishDraft(http, a.appId, a.h);
    await http.delete(`/v1/manage/shops/${a.merchantId}`).set(a.h).send({ name: 'Shop A', password: a.password }).expect(200);
    await publishDraft(http, b.appId, b.h);
    await http.post(`/v1/manage/shops/${a.merchantId}/restore`).set({ authorization: a.h.authorization }).expect(200);
    expect([await live(a), await live(b)]).toEqual([404, 200]);
  });
});
