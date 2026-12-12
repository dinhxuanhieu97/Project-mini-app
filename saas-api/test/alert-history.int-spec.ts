import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import request from 'supertest';
import { addMember, createTestApp, registerShop, resetDb, TEST_DB_ADMIN_URL, type Shop } from './helpers';

const route = '/v1/manage/alerts/history';
const dayMs = 86_400_000;

describe('Lịch sử thông báo cho chuông', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const db = new Client({ connectionString: TEST_DB_ADMIN_URL });

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
    await db.connect();
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await db.end();
    await app?.close();
  });

  async function order(shop: Shop, at: Date) {
    const id = randomUUID();
    const code = `DH-${id}`;
    await db.query(
      `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, total, created_at)
       VALUES ($1, $2, $3, $1, 'Khách thử', '0912345678', '12 Lê Lợi', 50000, $4)`,
      [id, shop.merchantId, code, at],
    );
    await db.query(
      `INSERT INTO order_items (order_id, merchant_id, position, product_id, name, price, quantity)
       VALUES ($1, $2, 1, $1, 'Sản phẩm thử', 50000, 1)`,
      [id, shop.merchantId],
    );
    return { id, code };
  }

  async function booking(shop: Shop, at: Date, source: 'online' | 'shop') {
    const id = randomUUID();
    const code = `LH-${id}`;
    await db.query(
      `INSERT INTO bookings (id, merchant_id, code, client_ref, service_id, service_name, price, duration_min,
         starts_at, ends_at, customer_name, customer_phone, created_at, source)
       VALUES ($1, $2, $3, $1, $1, 'Dịch vụ thử', 100000, 60,
         $4::timestamptz + interval '1 day', $4::timestamptz + interval '25 hours', 'Khách thử', '0912345678', $4, $5)`,
      [id, shop.merchantId, code, at, source],
    );
    return { id, code };
  }

  it('giữ đơn/lịch online đã xử lý, mã ổn định, mục mới trước và không trả thông tin cá nhân', async () => {
    const shop = await registerShop(http);
    const orderAt = new Date(Date.now() - dayMs);
    const bookingAt = new Date(Date.now() - 60_000);
    const o = await order(shop, orderAt);
    const b = await booking(shop, bookingAt, 'online');
    await booking(shop, bookingAt, 'shop');
    await order(shop, new Date(Date.now() - 8 * dayMs));
    await db.query("UPDATE bookings SET status = 'confirmed' WHERE id = $1", [b.id]);

    const get = () => http.get(route).set(shop.h).expect(200);
    expect((await get()).body).toEqual({ items: [
      { id: `booking:${b.id}`, kind: 'booking', entityId: b.id, code: b.code, status: 'confirmed', at: bookingAt.toISOString() },
      { id: `order:${o.id}`, kind: 'order', entityId: o.id, code: o.code, status: 'new', at: orderAt.toISOString() },
    ] });
    await http.put(`/v1/manage/orders/${o.id}/status`).set(shop.h).send({ status: 'confirmed' }).expect(200);
    expect((await get()).body.items[1]).toMatchObject({ id: `order:${o.id}`, status: 'confirmed' });
  });

  it('chỉ đọc shop đang chọn, kể cả khi người dùng có quyền ở cả hai shop', async () => {
    const a = await registerShop(http);
    const b = await registerShop(http);
    await order(a, new Date(Date.now() - 1000));
    await http.get(route).expect(401);
    expect((await http.get(route).set(b.h).expect(200)).body).toEqual({ items: [] });
    const headers = { ...b.h, 'x-merchant-id': a.merchantId };
    await http.get(route).set(headers).expect(403);
    await addMember(a.merchantId, b.userId, 'STAFF');
    expect((await http.get(route).set(headers).expect(200)).body.items).toHaveLength(1);
    expect((await http.get(route).set(b.h).expect(200)).body.items).toHaveLength(0);
  });

  it('chỉ lấy 50 mục gần nhất trong danh sách gộp', async () => {
    const shop = await registerShop(http);
    const now = Date.now();
    const oldest = await order(shop, new Date(now - dayMs));
    for (let i = 0; i < 50; i++) await order(shop, new Date(now - 60_000 - i * 1000));
    const newest = await booking(shop, new Date(now - 1000), 'online');
    const { items } = (await http.get(route).set(shop.h).expect(200)).body;
    expect(items).toHaveLength(50);
    expect(items[0].entityId).toBe(newest.id);
    expect(items.map((item: { entityId: string }) => item.entityId)).not.toContain(oldest.id);
  });
});
