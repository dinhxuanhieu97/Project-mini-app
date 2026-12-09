import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, topUp } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

describe('Kho tiện ích', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ clock });
    http = request(app.getHttpServer());
    await admin(`INSERT INTO plans (key, name, limits) VALUES ('onebranch', 'Một chi nhánh', '{"items.branch": 1, "storage_bytes": 1000}') ON CONFLICT (key) DO NOTHING`);
  });
  afterAll(async () => {
    await resetDb();
    await admin(`DELETE FROM plans WHERE key = 'onebranch'`);
    await app.close();
  });
  beforeEach(resetDb);

  const row = async (h: Record<string, string>, key: string) =>
    (await http.get('/v1/manage/entitlements/summary').set(h).expect(200)).body.limits.find((l: any) => l.key === key);
  const addBranch = (h: Record<string, string>, title: string) => http.post('/v1/manage/content/branch').set(h).send({ title, data: { address: '12 Lê Lợi, Quận 1', phone: '0901 234 567' } });
  const claim = (h: Record<string, string>, key: string) => http.post(`/v1/manage/addons/${key}/claim`).set(h);

  it('danh mục theo bảng giá tham chiếu', async () => {
    const s = await registerShop(http);
    const list = (await http.get('/v1/manage/addons').set(s.h).expect(200)).body;
    expect(list.map((a: any) => [a.key, a.priceCredit, a.months])).toEqual([
      ['storage-5gb', 149, 12],
      ['storage-30gb', 449, 12],
      ['storage-100gb', 899, 12],
      ['branch-1', 499, 12],
      ['branch-5', 1499, 12],
      ['branch-20', 4999, 12],
    ]);
  });

  it('nhận +1 chi nhánh thì tạo được chi nhánh thứ 2; hạn 12 tháng', async () => {
    const s = await registerShop(http, 'Một chi nhánh');
    await admin(`UPDATE merchants SET plan_key = 'onebranch' WHERE id = $1`, [s.merchantId]);
    await addBranch(s.h, 'CN1').expect(201);
    expect((await addBranch(s.h, 'CN2').expect(422)).body.code).toBe('LIMIT_REACHED');

    await topUp(http, s, 499000);
    const got = (await claim(s.h, 'branch-1').expect(201)).body;
    expect(new Date(got.expiresAt).getTime()).toBeGreaterThan(clock.now().getTime() + 360 * 86400_000);
    expect(await row(s.h, 'items.branch')).toMatchObject({ quota: 2, extra: 1 });
    await addBranch(s.h, 'CN2').expect(201);
    await addBranch(s.h, 'CN3').expect(422);

    const stored = (await admin('SELECT key, quota, source FROM entitlements WHERE merchant_id = $1', [s.merchantId])).rows;
    expect(stored).toEqual([{ key: 'items.branch', quota: '1', source: 'addon:branch-1' }]);
  });

  it('+5 GB cộng vào dung lượng', async () => {
    const s = await registerShop(http, 'Dung lượng');
    const before = (await row(s.h, 'storage_bytes')).quota;
    await topUp(http, s, 149000);
    await claim(s.h, 'storage-5gb').expect(201);
    expect((await row(s.h, 'storage_bytes')).quota).toBe(before + 5 * 1024 ** 3);
  });

  it('phân quyền và khóa lạ', async () => {
    const owner = await registerShop(http);
    const staff = await registerShop(http);
    await addMember(owner.merchantId, staff.userId, 'STAFF');
    const h = { ...staff.h, 'x-merchant-id': owner.merchantId };
    await http.get('/v1/manage/addons').set(h).expect(200);
    await claim(h, 'branch-1').expect(403);
    await http.get('/v1/manage/addons').expect(401);
    await http.post('/v1/manage/addons/branch-1/claim').expect(401);
    expect((await claim(owner.h, 'khong-co').expect(404)).body.code).toBe('ADDON_NOT_FOUND');
    await topUp(http, owner, 5_000_000);
    await admin(`UPDATE addons SET active = false WHERE key = 'branch-20'`);
    try {
      await claim(owner.h, 'branch-20').expect(404);
    } finally {
      await admin(`UPDATE addons SET active = true WHERE key = 'branch-20'`);
    }
  });

  it('chéo tenant: quyền lợi chỉ thuộc shop nhận; role ứng dụng không tự cấp được', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await topUp(http, a, 2_000_000);
    await claim(a.h, 'branch-5').expect(201);
    expect((await row(b.h, 'items.branch')).extra).toBe(0);
    expect((await row(a.h, 'items.branch')).extra).toBe(5);
    const c = await appRoleClient();
    try {
      await expect(c.query(`INSERT INTO entitlements (id, merchant_id, key, quota) VALUES (gen_random_uuid(), $1, 'items.branch', 99)`, [b.merchantId])).rejects.toThrow(/permission denied/);
      await expect(c.query(`UPDATE addons SET price_credit = 0`)).rejects.toThrow(/permission denied/);
      // Chưa đặt shop thì hàm từ chối.
      await expect(c.query(`SELECT * FROM claim_addon('branch-1', now())`)).rejects.toThrow(/no merchant/);
      // Đặt shop A nhưng không thể cấp cho shop B: hàm luôn dùng shop của phiên.
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [a.merchantId]);
      await c.query(`SELECT * FROM claim_addon('branch-1', now())`);
      await c.query('COMMIT');
    } finally {
      await c.end();
    }
    expect((await row(a.h, 'items.branch')).extra).toBe(6);
    expect((await row(b.h, 'items.branch')).extra).toBe(0);
  });
});
