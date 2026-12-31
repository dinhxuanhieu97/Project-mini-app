import type { SalesSettings } from '@saas/schema';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { adminSql, appRoleClient, createTestApp, platformTransfer, registerShop, resetDb, unlimitedShops, type Shop } from './helpers';
import { operator } from './platform-fixture';
import { TEMPLATES } from '../src/templates/catalog';

const path = '/v1/platform/sales-settings';
const info = '/v1/public/sales-info';
const support = { hotline: '19001234', zalo: 'https://oa.zalo.me/12345', email: 'hotro@example.com' };
const minimum = { products: 10, branches: 1, storageMb: 2, each: 10 };
const reason = 'Đổi chính sách bán hàng';

describe('Cài đặt bán hàng và liên hệ', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let own: Awaited<ReturnType<typeof operator>>;
  let initial: SalesSettings;
  const read = async (): Promise<SalesSettings> => (await http.get(path).set(own.h).expect(200)).body;
  const put = (group: string, data: object, version = initial.version) =>
    http.put(path + '/' + group).set(own.h).send({ version, reason, password: own.password, otp: own.codes.shift(), ...data });

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  beforeEach(async () => {
    await resetDb();
    own = await operator(http, 'SUPER');
    initial = await read();
  });
  afterEach(async () => {
    // Trả lại các bảng dùng chung với test gói và ví.
    await adminSql(`UPDATE sales_settings SET hotline=DEFAULT,zalo=DEFAULT,email=DEFAULT,discount24=DEFAULT;
      UPDATE sales_features SET visible=true,price_credit=600 WHERE key='members';
      UPDATE addons SET price_credit=299,active=true WHERE key='storage-5gb';
      UPDATE addons SET active=false WHERE plan_key IS NOT NULL;
      UPDATE plans SET limits=limits || '{"items.product":500,"items.branch":50,"storage_bytes":209715200,
        "items.banner":200,"items.service":200,"items.promotion":200,"items.post":200,"items.category":200}' WHERE key='free'`);
  });
  afterAll(async () => { await resetDb(); await app.close(); });

  it('chỉ SUPER được xem và sửa, kể cả khi gọi thẳng DB', async () => {
    const admin = await operator(http, 'ADMIN', 'admin@example.com');
    await http.get(path).expect(401);
    await http.get(path).set(admin.h).expect(403);
    await http.put(path + '/support').set(admin.h).send(support).expect(403);
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [admin.userId]);
      await expect(c.query('SELECT platform_sales_settings()')).rejects.toMatchObject({ code: '42501' });
      const save = (body: object) => c.query("SELECT platform_set_sales_settings('support',$1,$2,$3)", [initial.version, body, reason]);
      await expect(save(support)).rejects.toMatchObject({ code: '42501' });
      await c.query("SELECT set_config('app.user_id',$1,false)", [own.userId]);
      for (const sql of ['SELECT sales_snapshot()', "SELECT sales_free_limits('{}')", 'SELECT plans_open_sale()',
        'UPDATE sales_settings SET discount24=0', 'UPDATE sales_features SET visible=true',
        'UPDATE addons SET active=true', "UPDATE plans SET limits='{}'", 'DELETE FROM entitlements']) {
        await expect(c.query(sql)).rejects.toMatchObject({ code: '42501' });
      }
      await expect(save({ ...support, zalo: 'javascript:alert(1)' })).rejects.toMatchObject({ code: '23514' });
      await expect(c.query("SELECT platform_set_sales_settings('free-plan',$1,$2,$3)",
        [initial.version, { ...minimum, each: 1 }, reason])).rejects.toMatchObject({ code: '22023' });
      await save(support);
      await expect(save(support)).rejects.toMatchObject({ code: 'SS001' });
    } finally { await c.end(); }
    expect((await read()).support).toEqual(support);
  });

  it('không ghi khi thiếu lý do, sai mật khẩu, sai mã hoặc sai thông tin liên hệ', async () => {
    for (const bad of [{ password: 'sai' }, { otp: 'aaaa-aaaa' }, { otp: '' }, { reason: ' ' },
      { hotline: '1234567890' }, { hotline: 'tel:0901234567' }, { zalo: 'http://zalo.me/abc' },
      { zalo: 'https://zalo.me.example.com/abc' }, { zalo: 'javascript:alert(1)' }, { email: 'mailto:a@b.vn' }]) {
      await http.put(path + '/support').set(own.h).send({ version: initial.version, reason, password: own.password,
        otp: own.codes[0], ...support, ...bad }).expect(400);
    }
    expect(await read()).toEqual(initial);
    const r = await put('support', { hotline: '1800 1234', zalo: '0901234567', email: '' }).expect(200);
    expect(r.body.support).toEqual({ hotline: '18001234', zalo: '0901234567', email: '' });
    await put('support', initial.support, r.body.version).expect(200);
  });

  it('hai lần lưu cùng phiên bản chỉ ghi một lần, nhật ký đủ trước và sau', async () => {
    const results = await Promise.all([put('support', support), put('support', { ...support, hotline: '+84901234567' })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('SETTINGS_CHANGED');
    const current = await read();
    expect(current).toEqual(results.find((r) => r.status === 200)!.body);
    expect(current.version).toBe(initial.version + 1);
    expect((await adminSql("SELECT before,after,reason FROM platform_audit_log WHERE actor_id=$1 AND action='sales.support'",
      [own.userId])).rows).toEqual([{ before: initial, after: current, reason }]);
    expect((await http.get(info).expect(200)).body.support).toEqual(current.support);
  });

  it('khách chỉ thấy giá được công khai, không sửa được giá gói', async () => {
    expect(initial.features).toHaveLength(6);
    expect(initial.addons.every((a) => !a.key.startsWith('plan-'))).toBe(true);
    const visible = { wallet_gateways: { priceCredit: 1200, months: 12 } };
    await http.get(info).expect('Cache-Control', /max-age=60/).expect(200, {
      support: initial.support, discount24: 10, features: { members: { priceCredit: 600, months: 12 }, ...visible },
    });
    const item = { key: 'members', priceCredit: 800, visible: false };
    await put('features', { discount24: 51, items: [item] }).expect(400);
    await put('features', { discount24: 20, items: [{ ...item, priceCredit: 0 }] }).expect(400);
    await put('features', { discount24: 20, items: [item, item] }).expect(400);
    await put('addons', { items: [{ key: 'plan-ban-hang-12', priceCredit: 1, active: true }] }).expect(400);
    const r = await put('features', { discount24: 20, items: [item] }).expect(200);
    expect(r.body.features).toContainEqual(item);
    await http.get(info).expect(200, { support: initial.support, discount24: 20, features: visible });
  });

  it('đổi giá lúc chờ chuyển khoản thì tiền nằm trong ví', async () => {
    const s = await registerShop(http);
    const key = 'storage-5gb';
    const buy = () => http.post('/v1/manage/addons/' + key + '/orders').set(s.h).send({ priceCredit: 299 });
    const order = (await buy().expect(201)).body.order;
    await put('addons', { items: [{ key, priceCredit: 300, active: true }] }).expect(200);
    await platformTransfer(http, { content: order.payment.content, amount: 299_000 }).expect(200);
    expect((await http.get('/v1/manage/addons/order').set(s.h).expect(200)).body.order.status).toBe('price_changed');
    expect((await http.get('/v1/manage/wallet').set(s.h).expect(200)).body.balance).toBe(299);
    expect((await buy().expect(409)).body.code).toBe('PRICE_CHANGED');
  });

  it('giữ mức cũ theo từng cửa hàng qua nhiều lần hạ, tăng và mở bán', async () => {
    const paid = await registerShop(http);
    await adminSql("UPDATE merchants SET plan_key='ban-hang' WHERE id=$1", [paid.merchantId]);
    const quota = async (s: Shop) => {
      const rows = (await http.get('/v1/manage/entitlements/summary').set(s.h).expect(200)).body.limits;
      return Object.fromEntries(rows.map((r: { key: string; quota: number }) => [r.key, r.quota]));
    };
    const first = { ...own, h: own.portal };
    const old = await quota(first);
    const change = async (products: number) => {
      await put('free-plan', { ...minimum, products }, (await read()).version).expect(200);
    };
    await change(300);
    const middle = await registerShop(http);
    await change(150);
    const recent = await registerShop(http);
    await change(250);
    expect(await quota(first)).toEqual(old);
    await change(200);
    await adminSql('SELECT plans_open_sale()');
    await adminSql('SELECT plans_open_sale()');
    expect(await quota(first)).toEqual(old);
    expect((await quota(middle))['items.product']).toBe(300);
    expect((await quota(recent))['items.product']).toBe(250);
    expect((await quota(await registerShop(http)))['items.product']).toBe(100);
    expect((await adminSql("SELECT 1 FROM entitlements WHERE source='legacy' AND merchant_id=$1", [paid.merchantId])).rows).toEqual([]);
  });

  it('mức sàn đủ cho từng mẫu trong Kho mẫu', async () => {
    for (const key of Object.keys(minimum) as (keyof typeof minimum)[]) {
      await put('free-plan', { ...minimum, [key]: minimum[key] - 1 }).expect(400);
    }
    await put('free-plan', minimum).expect(200);
    await unlimitedShops(own.userId);
    for (const { slug } of TEMPLATES) {
      const r = await http.post('/v1/manage/shops').set({ authorization: own.portal.authorization })
        .send({ shopName: 'Thử', templateSlug: slug, importSample: true });
      expect([slug, r.status]).toEqual([slug, 201]);
      const limits = (await http.get('/v1/manage/entitlements/summary').set({ ...own.portal, 'x-merchant-id': r.body.id }).expect(200)).body.limits;
      expect([slug, limits.filter((l: { used: number; quota: number }) => l.used > l.quota)]).toEqual([slug, []]);
    }
  }, 60_000);
});
