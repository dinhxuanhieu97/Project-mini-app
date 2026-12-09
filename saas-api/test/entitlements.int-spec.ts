import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

describe('Gói và hạn mức', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ clock });
    http = request(app.getHttpServer());
    await admin(`INSERT INTO plans (key, name, limits) VALUES ('tiny', 'Nhỏ', '{"items.category": 1, "storage_bytes": 1000}') ON CONFLICT (key) DO NOTHING`);
  });
  afterAll(async () => {
    await resetDb();
    await admin(`DELETE FROM plans WHERE key = 'tiny'`);
    await app.close();
  });
  beforeEach(resetDb);

  const summary = async (h: Record<string, string>) => (await http.get('/v1/manage/entitlements/summary').set(h).expect(200)).body;
  const row = (s: any, key: string) => s.limits.find((l: any) => l.key === key);
  const addCategory = (h: Record<string, string>, title: string) => http.post('/v1/manage/content/category').set(h).send({ title, data: {} });
  const grant = (merchantId: string, key: string, quota: number, expiresAt: Date | null) =>
    admin('INSERT INTO entitlements (id, merchant_id, key, quota, expires_at) VALUES ($1, $2, $3, $4, $5)', [randomUUID(), merchantId, key, quota, expiresAt]);

  it('shop mới ở gói Miễn phí với giới hạn đang chạy; mức đã dùng tính từ dữ liệu thật', async () => {
    const s = await registerShop(http, 'Luna');
    const sum = await summary(s.h);
    expect(sum.plan).toEqual({ key: 'free', name: 'Miễn phí', expiresAt: null, locked: false });
    expect(sum.grants).toEqual([]);
    expect(row(sum, 'storage_bytes')).toMatchObject({ quota: 200 * 1024 * 1024, used: 0, unit: 'bytes', extra: 0 });
    expect(row(sum, 'items.product')).toMatchObject({ quota: 500, used: 0, unit: 'count' });
    expect(row(sum, 'items.branch').quota).toBe(50);
    await addCategory(s.h, 'Da').expect(201);
    expect(row(await summary(s.h), 'items.category').used).toBe(1);
  });

  it('vượt hạn mức gói thì từ chối; quyền lợi còn hạn cộng thêm; hết hạn thì mất', async () => {
    const s = await registerShop(http, 'Nhỏ');
    await admin(`UPDATE merchants SET plan_key = 'tiny' WHERE id = $1`, [s.merchantId]);
    await addCategory(s.h, 'A').expect(201);
    const r = await addCategory(s.h, 'B').expect(422);
    expect(r.body.code).toBe('LIMIT_REACHED');

    await grant(s.merchantId, 'items.category', 2, new Date(clock.now().getTime() + 10 * 60_000));
    const sum = await summary(s.h);
    expect(row(sum, 'items.category')).toMatchObject({ quota: 3, extra: 2 });
    await addCategory(s.h, 'B').expect(201);
    await addCategory(s.h, 'C').expect(201);
    await addCategory(s.h, 'D').expect(422);

    clock.advance(11 * 60_000); // dưới 15 phút để phiên đăng nhập của test còn hạn
    expect(row(await summary(s.h), 'items.category')).toMatchObject({ quota: 1, extra: 0, used: 3 });
    expect((await addCategory(s.h, 'E').expect(422)).body.code).toBe('LIMIT_REACHED');
  });

  it('dung lượng ảnh theo gói: ảnh vượt thì QUOTA_EXCEEDED, cấp thêm dung lượng thì tải được', async () => {
    const s = await registerShop(http, 'Nhỏ');
    await admin(`UPDATE merchants SET plan_key = 'tiny' WHERE id = $1`, [s.merchantId]);
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(1200)]);
    const up = () => http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(png);
    expect((await up().expect(413)).body.code).toBe('QUOTA_EXCEEDED');
    await grant(s.merchantId, 'storage_bytes', 5000, null);
    await up().expect(201);
    expect(row(await summary(s.h), 'storage_bytes')).toMatchObject({ quota: 6000, used: png.length });
  });

  it('mọi vai trò xem được, cần đăng nhập', async () => {
    const s = await registerShop(http);
    const staff = await registerShop(http);
    await addMember(s.merchantId, staff.userId, 'STAFF');
    await summary({ ...staff.h, 'x-merchant-id': s.merchantId });
    await http.get('/v1/manage/entitlements/summary').expect(401);
  });

  it('chéo tenant: quyền lợi và gói của shop này không đổi hạn mức shop kia; ứng dụng không tự cấp quyền lợi', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await grant(a.merchantId, 'items.product', 100, null);
    expect(row(await summary(a.h), 'items.product').quota).toBe(600);
    expect(row(await summary(b.h), 'items.product')).toMatchObject({ quota: 500, extra: 0 });

    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT 1 FROM entitlements')).rowCount).toBe(0); // chưa đặt shop: không thấy gì
      await expect(c.query(`INSERT INTO entitlements (id, merchant_id, key, quota) VALUES ($1, $2, 'items.product', 1)`, [randomUUID(), a.merchantId])).rejects.toThrow(/permission denied/);
      await expect(c.query(`UPDATE merchants SET plan_key = 'tiny'`)).rejects.toThrow();
    } finally {
      await c.end();
    }
  });
});
