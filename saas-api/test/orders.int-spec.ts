import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ManageOrder, OrderReceipt } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { addMember, adminSql, appRoleClient, createTestApp, expectPaging, registerShop, resetDb, setMerchantStatus, type Shop, publishDraft } from './helpers';

describe('Đơn hàng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 4 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const product = async (s: Shop, price: number, extra: object = {}) =>
    (await http.post('/v1/manage/content/product').set(s.h).send({ title: `SP ${price}`, data: { price, unit: 'Chai' }, ...extra }).expect(201)).body;
  async function openShop() {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    return s;
  }
  const body = (items: { productId: string; quantity: number }[], expectedTotal: number, extra: object = {}) => ({
    clientRef: randomUUID(),
    items,
    customer: { name: 'Nguyễn An', phone: '+84 912.345.678', address: '12 Lê Lợi, Quận 1' },
    expectedTotal,
    ...extra,
  });
  const place = (s: Shop, b: object) => http.post('/v1/public/orders').query({ merchantId: s.merchantId }).send(b);
  const list = (s: Shop, query: object = {}) => http.get('/v1/manage/orders').set(s.h).query(query);
  const setStatus = (s: Shop, id: string, status: string) => http.put(`/v1/manage/orders/${id}/status`).set(s.h).send({ status });

  it('đặt đơn: máy chủ tính giá, chép tên và giá, biên nhận không chứa thông tin cá nhân', async () => {
    const s = await openShop();
    const a = await product(s, 100000);
    const b = await product(s, 25000);
    const input = body([{ productId: a.id, quantity: 2 }, { productId: b.id, quantity: 1 }], 225000, { note: 'Giao giờ hành chính' });
    const r = (await place(s, input).expect(201)).body;
    expect(OrderReceipt.strict().safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ status: 'new', total: 225000 });
    expect(JSON.stringify(r)).not.toContain('912345678');

    // Đổi giá và xóa sản phẩm không làm đổi đơn cũ.
    await http.put(`/v1/manage/products/${a.id}/status`).set(s.h).send({ status: 'trash' }).expect(200);
    await http.delete(`/v1/manage/content/product/${a.id}`).set(s.h).expect(204);
    const l = (await list(s).expect(200)).body;
    expect(ManageOrder.safeParse(l.items[0]).success).toBe(true);
    expect(l.newCount).toBe(1);
    expect(l.items[0].customer.phone).toBe('0912345678');
    expect(l.items[0].items.map((i: any) => [i.name, i.price, i.quantity])).toEqual([['SP 100000', 100000, 2], ['SP 25000', 25000, 1]]);
    const again = await http.get(`/v1/public/orders/${input.clientRef}`).query({ merchantId: s.merchantId }).expect(200);
    expect(again.body).toEqual(r);
  });

  it('gửi lại cùng mã thiết bị (kể cả song song) chỉ tạo một đơn', async () => {
    const s = await openShop();
    const p = await product(s, 1000);
    const input = body([{ productId: p.id, quantity: 1 }], 1000);
    const results = await Promise.all([place(s, input), place(s, input), place(s, input)]);
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(results.map((r) => r.body.code)).size).toBe(1);
    expect((await list(s)).body.items).toHaveLength(1);
  });

  it('shop chỉ nhận liên hệ: không báo giá giỏ, không nhận đơn mới; đơn cũ vẫn xem được; tắt đi thì nhận lại (S508)', async () => {
    const s = await openShop();
    const other = await openShop();
    const p = await product(s, 1000);
    const q = await product(other, 1000);
    const input = body([{ productId: p.id, quantity: 1 }], 1000);
    await place(s, input).expect(201);
    const contact = (on: boolean) => http.put('/v1/manage/profile').set(s.h).send(on ? { contactOnly: true } : {}).expect(200);
    const content = async () => (await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body;

    expect((await contact(true)).body).toEqual({ contactOnly: true });
    // Nằm ngoài `profile`: Mini App bản cũ kiểm chặt `profile`, gặp trường lạ ở đó thì bỏ cả gói nội dung.
    expect(await content()).toMatchObject({ contactOnly: true, profile: {} });
    expect((await content()).profile).toEqual({});
    expect((await place(s, body([{ productId: p.id, quantity: 1 }], 1000)).expect(409)).body.code).toBe('CONTACT_ONLY');
    const quote = await http.post('/v1/public/orders/quote').query({ merchantId: s.merchantId }).send({ items: input.items }).expect(409);
    expect(quote.body.code).toBe('CONTACT_ONLY');
    // Gửi lại đơn đã đặt trước đó vẫn nhận đúng biên nhận, không báo lỗi.
    await place(s, input).expect(201);
    await place(other, body([{ productId: q.id, quantity: 1 }], 1000)).expect(201);

    await contact(false);
    expect(await content()).not.toHaveProperty('contactOnly');
    await place(s, body([{ productId: p.id, quantity: 1 }], 1000)).expect(201);
  });

  it('từ chối: giá đã đổi, sản phẩm ẩn, dữ liệu sai, tự đặt giá, shop chưa xuất bản hoặc tạm ngưng', async () => {
    const s = await openShop();
    const p = await product(s, 1000);
    const hidden = await product(s, 2000, { visible: false });
    const line = [{ productId: p.id, quantity: 1 }];
    expect((await place(s, body(line, 999)).expect(409)).body.code).toBe('PRICE_CHANGED');
    const gone = await place(s, body([...line, { productId: hidden.id, quantity: 1 }], 3000)).expect(409);
    expect(gone.body).toMatchObject({ code: 'ITEM_UNAVAILABLE', issues: [{ path: ['items', 1], message: hidden.id }] });
    await place(s, body([{ productId: p.id, quantity: 0 }], 0)).expect(400);
    await place(s, body([{ productId: p.id, quantity: 100 }], 100000)).expect(400);
    await place(s, body([...line, ...line], 2000)).expect(400);
    await place(s, body([{ productId: p.id, quantity: 1, price: 1 } as any], 1)).expect(400);
    await place(s, body(line, 1000, { customer: { name: 'A', phone: '123', address: 'Đường số 1' } })).expect(400);
    await setMerchantStatus(s.merchantId, 'suspended');
    await place(s, body(line, 1000)).expect(404);
    const draft = await registerShop(http);
    const q = await product(draft, 1000);
    await place(draft, body([{ productId: q.id, quantity: 1 }], 1000)).expect(404);
  });

  it('giới hạn số đơn theo số điện thoại', async () => {
    const s = await openShop();
    const p = await product(s, 1000);
    const one = () => place(s, body([{ productId: p.id, quantity: 1 }], 1000));
    for (let i = 0; i < 4; i++) await one().expect(201);
    expect((await one().expect(429)).body.code).toBe('TOO_MANY_ORDERS');
  });

  it('trạng thái chỉ đi đúng chiều; STAFF được xử lý đơn', async () => {
    const s = await openShop();
    const p = await product(s, 1000);
    await place(s, body([{ productId: p.id, quantity: 1 }], 1000)).expect(201);
    const staff = await registerShop(http);
    await addMember(s.merchantId, staff.userId, 'STAFF');
    const asStaff: Shop = { ...staff, h: { ...staff.h, 'x-merchant-id': s.merchantId } };
    const id = (await list(asStaff).expect(200)).body.items[0].id;
    await setStatus(asStaff, id, 'done').expect(409);
    await setStatus(asStaff, id, 'confirmed').expect(200);
    await setStatus(s, id, 'done').expect(200);
    expect((await setStatus(s, id, 'cancelled').expect(409)).body.code).toBe('INVALID_TRANSITION');
    expect((await list(s, { status: 'done' })).body.items).toHaveLength(1);
    expect((await list(s, { status: 'new' })).body.items).toHaveLength(0);
    await list(s, { status: 'x' }).expect(400);
    await http.get('/v1/manage/orders').expect(401);
  });

  it('chéo tenant: không đặt được hàng của shop khác, không xem hay sửa đơn của shop khác', async () => {
    const a = await openShop();
    const b = await openShop();
    const pa = await product(a, 1000);
    expect((await place(b, body([{ productId: pa.id, quantity: 1 }], 1000)).expect(409)).body.code).toBe('ITEM_UNAVAILABLE');
    const input = body([{ productId: pa.id, quantity: 1 }], 1000);
    await place(a, input).expect(201);
    const id = (await list(a)).body.items[0].id;
    expect((await list(b)).body.items).toHaveLength(0);
    await setStatus(b, id, 'cancelled').expect(404);
    await http.get(`/v1/public/orders/${input.clientRef}`).query({ merchantId: b.merchantId }).expect(404);
    await list({ ...b, h: { ...b.h, 'x-merchant-id': a.merchantId } }).expect(403);

    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT 1 FROM orders')).rowCount).toBe(0); // không đặt ngữ cảnh shop
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.merchant_id', $1, true)", [a.merchantId]);
      expect((await c.query('SELECT 1 FROM orders')).rowCount).toBe(1);
      await expect(c.query('UPDATE orders SET total = 0')).rejects.toThrow(/permission denied/);
      await c.query('ROLLBACK');
      await expect(c.query('DELETE FROM order_items')).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });

  it('chia trang: đủ đơn, mới nhất trước, lọc trạng thái đếm riêng, không lẫn cửa hàng khác', async () => {
    const s = await registerShop(http, 'Nhiều đơn');
    const other = await registerShop(http, 'Shop khác');
    await adminSql(
      `WITH o AS (INSERT INTO orders (id, merchant_id, code, client_ref, status, customer_name, customer_phone, customer_address, total)
       SELECT ('00000000-0000-7000-8000-' || lpad(g::text, 12, '0'))::uuid, $1, 'DH-P' || g, gen_random_uuid(), CASE WHEN g <= 22 THEN 'new' ELSE 'done' END, 'K', '0912345678', '12 Lê Lợi', g
       FROM generate_series(1, 45) g RETURNING id, merchant_id)
       INSERT INTO order_items (order_id, merchant_id, position, product_id, name, price, quantity) SELECT id, merchant_id, 0, gen_random_uuid(), 'SP', 1000, 1 FROM o`,
      [s.merchantId],
    );
    const all = await expectPaging((q) => list(s, q), 45);
    expect(all.map((o) => o.total)).toEqual(Array.from({ length: 45 }, (_, i) => 45 - i));
    expect((await list(s, { status: 'new', page: 2 }).expect(200)).body).toMatchObject({ total: 22, page: 2, newCount: 22, items: [{ total: 2 }, { total: 1 }] });
    expect((await list(other).expect(200)).body).toMatchObject({ items: [], total: 0, page: 1, newCount: 0 });
  });
});

describe('Đơn hàng: giới hạn theo IP', () => {
  it('chặn khi một IP gửi quá nhiều lần', async () => {
    const app = await createTestApp({ orders: { perIp: 2 } });
    const http = request(app.getHttpServer());
    const send = () => http.post('/v1/public/orders').query({ merchantId: randomUUID() }).send({});
    await send().expect(400);
    await send().expect(400);
    await send().expect(429);
    await app.close();
  });
});
