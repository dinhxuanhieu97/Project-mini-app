import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, topUp, type Shop, publishDraft } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

describe('Hết hạn gói: khóa mềm', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ clock });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const summary = async (h: Record<string, string>) => (await http.get('/v1/manage/entitlements/summary').set(h).expect(200)).body;
  const expireIn = (s: Shop, ms: number) => admin('UPDATE merchants SET plan_expires_at = $2 WHERE id = $1', [s.merchantId, new Date(clock.now().getTime() + ms)]);
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(100)]);

  async function openShop() {
    const s = await registerShop(http, 'Luna Spa');
    await publishDraft(http, s.appId, s.h);
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Serum', data: { price: 100000 } }).expect(201)).body;
    return { s, p };
  }

  it('còn hạn thì sửa bình thường; summary báo ngày hết hạn', async () => {
    const { s } = await openShop();
    await expireIn(s, 10 * 60_000);
    const sum = await summary(s.h);
    expect(sum.plan.locked).toBe(false);
    expect(new Date(sum.plan.expiresAt).getTime()).toBeGreaterThan(clock.now().getTime());
    await http.post('/v1/manage/content/banner').set(s.h).send({ title: 'B', data: {} }).expect(201);
  });

  it('hết hạn: khóa sửa Builder, nội dung, ảnh; app khách, đơn hàng, xem và nhận tiện ích vẫn chạy', async () => {
    const { s, p } = await openShop();
    await expireIn(s, 10 * 60_000);
    clock.advance(11 * 60_000);
    expect((await summary(s.h)).plan.locked).toBe(true);

    const draft = (await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(200)).body;
    const blocked = [
      http.put(`/v1/manage/apps/${s.appId}/draft`).set(s.h).send(draft.config ?? draft),
      http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h),
      http.post(`/v1/manage/apps/${s.appId}/releases/1/rollback`).set(s.h),
      http.post('/v1/manage/content/banner').set(s.h).send({ title: 'B', data: {} }),
      http.put(`/v1/manage/content/product/${p.id}`).set(s.h).send({ title: 'Serum 2', data: { price: 1 } }),
      http.put(`/v1/manage/products/${p.id}/status`).set(s.h).send({ status: 'draft' }),
      http.delete(`/v1/manage/content/product/${p.id}`).set(s.h),
      http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(png),
      http.post('/v1/manage/products/import').set(s.h).send({ csv: 'Tên sản phẩm;Giá bán\nA;1000' }),
      http.put('/v1/manage/profile').set(s.h).send({}),
      http.post('/v1/manage/sample-images').set(s.h),
    ];
    for (const r of blocked) {
      const res = await r;
      expect([res.status, res.body.code]).toEqual([402, 'PLAN_EXPIRED']);
    }
    // Vẫn chạy: app khách, nội dung công khai, đặt đơn, xem quản trị, nhận tiện ích.
    const launch = (await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId }).expect(200)).body;
    expect(launch.preview).toBeFalsy();
    await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200);
    const order = await http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: randomUUID(), items: [{ productId: p.id, quantity: 1 }], customer: { name: 'An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: 100000 })
      .expect(201);
    expect((await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items.map((o: any) => o.code)).toEqual([order.body.code]);
    await http.get('/v1/manage/content/product').set(s.h).expect(200);
    await topUp(http, s, 499000); // nạp ví và mua tiện ích vẫn làm được khi bị khóa
    await http.post('/v1/manage/addons/branch-1/claim').set(s.h).expect(201);

    // Gia hạn thì mở lại ngay.
    await expireIn(s, 30 * 86400_000);
    await http.post('/v1/manage/content/banner').set(s.h).send({ title: 'B', data: {} }).expect(201);
  });

  it('summary liệt kê tiện ích còn hạn, bỏ cái đã hết hạn; mọi vai trò xem được', async () => {
    const { s } = await openShop();
    await topUp(http, s, 499000);
    await http.post('/v1/manage/addons/branch-1/claim').set(s.h).expect(201);
    await admin(`INSERT INTO entitlements (id, merchant_id, key, quota, expires_at, source) VALUES ($1, $2, 'storage_bytes', 100, $3, 'manual')`, [randomUUID(), s.merchantId, new Date(clock.now().getTime() - 1000)]);
    const staff = await registerShop(http);
    await addMember(s.merchantId, staff.userId, 'STAFF');
    const sum = await summary({ ...staff.h, 'x-merchant-id': s.merchantId });
    expect(sum.grants).toHaveLength(1);
    expect(sum.grants[0]).toMatchObject({ key: 'items.branch', label: 'Chi nhánh', quota: 1, source: 'addon:branch-1' });
  });

  it('chéo tenant: shop B hết hạn không ảnh hưởng shop A; role ứng dụng không tự gia hạn được', async () => {
    const a = await openShop();
    const b = await openShop();
    await expireIn(b.s, -1000);
    await http.post('/v1/manage/content/banner').set(a.s.h).send({ title: 'A', data: {} }).expect(201);
    await http.post('/v1/manage/content/banner').set(b.s.h).send({ title: 'B', data: {} }).expect(402);
    expect((await summary(a.s.h)).plan.locked).toBe(false);
    const c = await appRoleClient();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [b.s.merchantId]);
      await expect(c.query('UPDATE merchants SET plan_expires_at = NULL')).rejects.toThrow(/permission denied/);
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
  });
});
