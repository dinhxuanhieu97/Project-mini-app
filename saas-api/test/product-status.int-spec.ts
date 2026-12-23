import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { addMember, adminSql, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

describe('Trạng thái sản phẩm: đang bán, bản nháp, thùng rác (S396)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const openShop = async () => {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    return s;
  };
  const body = (title = 'Serum', extra: object = {}) => ({ title, data: { price: 1000 }, ...extra });
  const add = async (s: Shop, title?: string, extra?: object) => (await http.post('/v1/manage/content/product').set(s.h).send(body(title, extra)).expect(201)).body;
  const status = (s: Shop, id: string, value: string) => http.put(`/v1/manage/products/${id}/status`).set(s.h).send({ status: value });
  const list = async (s: Shop) => ((await http.get('/v1/manage/content/product').set(s.h).expect(200)).body as any[]).map((p) => [p.title, p.visible]);
  const trash = async (s: Shop) => ((await http.get('/v1/manage/products/trash').set(s.h).expect(200)).body as any[]).map((p) => p.title);
  const seen = async (s: Shop) => ((await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body.products as any[]).map((p) => p.name);
  const detail = (s: Shop, id: string) => http.get(`/v1/public/products/${id}`).query({ merchantId: s.merchantId });
  const order = (s: Shop, productId: string) =>
    http.post('/v1/public/orders').query({ merchantId: s.merchantId }).send({ clientRef: randomUUID(), items: [{ productId, quantity: 1 }], customer: { name: 'Lan', phone: '0901234567', address: '12 Lê Lợi, Quận 1' }, expectedTotal: 1000 });

  it('bản nháp và thùng rác: khách không thấy, không mở, không đặt được; đang bán lại thì được', async () => {
    const s = await openShop();
    const p = await add(s);
    expect(await seen(s)).toEqual(['Serum']);
    for (const off of ['draft', 'trash']) {
      expect((await status(s, p.id, off).expect(200)).body).toMatchObject({ visible: false, trashedAt: off === 'trash' ? expect.any(String) : null });
      expect(await seen(s)).toEqual([]);
      await detail(s, p.id).expect(404);
      expect((await order(s, p.id)).status).toBeGreaterThanOrEqual(400);
      expect((await status(s, p.id, 'published').expect(200)).body).toMatchObject({ visible: true, trashedAt: null });
    }
    expect(await seen(s)).toEqual(['Serum']);
    await order(s, p.id).expect(201);
  });

  it('thùng rác tách khỏi danh sách, giữ nguyên dữ liệu và số còn; không sửa được khi còn ở đó', async () => {
    const s = await openShop();
    const p = await add(s, 'Serum', { stock: { track: true, levels: [{ variantId: null, quantity: 7, seen: null }] } });
    await add(s, 'Toner');
    await status(s, p.id, 'trash').expect(200);
    expect(await list(s)).toEqual([['Toner', true]]);
    expect(await trash(s)).toEqual(['Serum']);
    await http.put(`/v1/manage/content/product/${p.id}`).set(s.h).send(body('Đổi', { visible: true })).expect(404);
    await http.put(`/v1/manage/products/${p.id}/stock`).set(s.h).send({ track: false }).expect(404);
    expect((await status(s, p.id, 'draft').expect(200)).body).toMatchObject({ title: 'Serum', data: { price: 1000 }, stock: [{ variantId: null, quantity: 7 }] });
    expect(await trash(s)).toEqual([]);
  });

  it('chỉ xóa hẳn được sản phẩm đã ở thùng rác', async () => {
    const s = await openShop();
    const p = await add(s);
    const del = () => http.delete(`/v1/manage/content/product/${p.id}`).set(s.h);
    expect((await del().expect(409)).body.code).toBe('NOT_IN_TRASH');
    await status(s, p.id, 'trash').expect(200);
    await del().expect(204);
    await del().expect(404);
    expect(await trash(s)).toEqual([]);
  });

  it('thùng rác không tính hạn mức; hết chỗ thì không khôi phục được', async () => {
    const s = await openShop();
    const p = await add(s);
    await status(s, p.id, 'trash').expect(200);
    await adminSql(`INSERT INTO content_items (id, merchant_id, kind, title, data) SELECT gen_random_uuid(), '${s.merchantId}', 'product', 'SP ' || n, '{"price":1}' FROM generate_series(1, 499) n`);
    await add(s, 'Món thứ 500');
    expect((await status(s, p.id, 'draft').expect(422)).body.code).toBe('LIMIT_REACHED');
    expect(await trash(s)).toEqual(['Serum']);
  });

  it('nhập CSV trùng tên với món trong thùng rác thì tạo món mới; xuất CSV không có thùng rác', async () => {
    const s = await openShop();
    const p = await add(s);
    await status(s, p.id, 'trash').expect(200);
    expect((await http.get('/v1/manage/products/export').set(s.h).expect(200)).text).not.toContain('Serum');
    expect((await http.post('/v1/manage/products/import').set(s.h).send({ csv: 'Tên;Giá\nSerum;2000', apply: true }).expect(200)).body).toMatchObject({ created: 1, updated: 0 });
    expect(await list(s)).toEqual([['Serum', true]]);
    expect(await trash(s)).toEqual(['Serum']);
  });

  it('danh mục chỉ còn món trong thùng rác thì xóa được, món khôi phục thành chưa phân loại', async () => {
    const s = await openShop();
    const cat = (await http.post('/v1/manage/content/category').set(s.h).send({ title: 'Da', data: {} }).expect(201)).body;
    const p = await add(s, 'Serum', { parentId: cat.id });
    await http.delete(`/v1/manage/content/category/${cat.id}`).set(s.h).expect(409);
    await status(s, p.id, 'trash').expect(200);
    await http.delete(`/v1/manage/content/category/${cat.id}`).set(s.h).expect(204);
    expect((await status(s, p.id, 'draft').expect(200)).body.parentId).toBeNull();
  });

  it('nhân viên chỉ xem; cửa hàng khác không đổi, không thấy; trạng thái lạ và loại khác bị từ chối', async () => {
    const [a, b] = [await openShop(), await registerShop(http, 'Shop B')];
    const p = await add(a);
    const staff = await registerShop(http, 'Shop C');
    await addMember(a.merchantId, staff.userId, 'STAFF');
    await http.put(`/v1/manage/products/${p.id}/status`).set({ ...staff.h, 'x-merchant-id': a.merchantId }).send({ status: 'trash' }).expect(403);
    await status(b, p.id, 'trash').expect(404);
    await status(a, p.id, 'an').expect(400);
    const banner = (await http.post('/v1/manage/content/banner').set(a.h).send({ title: 'B', data: {} }).expect(201)).body;
    await status(a, banner.id, 'trash').expect(404);
    await status(a, p.id, 'trash').expect(200);
    expect(await trash(b)).toEqual([]);
    await http.delete(`/v1/manage/content/product/${p.id}`).set(b.h).expect(404);
    expect(await trash(a)).toEqual(['Serum']);
  });
});
