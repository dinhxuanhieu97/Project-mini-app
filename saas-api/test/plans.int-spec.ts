import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { openPlans } from '../scripts/plans-open';
import { TEMPLATES } from '../src/templates/catalog';
import { TEST_DB_ADMIN_URL, addMember, adminSql, appRoleClient, createTestApp, platformTransfer, publishDraft, registerShop, resetDb, topUp, unlimitedShops, type Shop } from './helpers';
import { operator } from './platform-fixture';

const Y1 = 'plan-ban-hang-12';
const Y2 = 'plan-ban-hang-24';
const PRICE = { [Y1]: 3600, [Y2]: 6480 } as Record<string, number>;
const DAY = 86400_000;

/** Đưa bảng gói về như trước lúc mở bán: DB test dùng chung với các file test khác. */
const closeSale = () =>
  adminSql(`UPDATE addons SET active = false, price_credit = CASE key WHEN '${Y1}' THEN 3600 ELSE 6480 END WHERE plan_key IS NOT NULL;
            UPDATE plans SET limits = limits || '{"items.product": 500, "items.branch": 50}' WHERE key = 'free'`);

describe('Gói trả phí của cửa hàng (S512)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({ plansOnSale: true });
    http = request(app.getHttpServer());
  });
  afterAll(async () => {
    await closeSale();
    await resetDb();
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    await closeSale();
    await openPlans(TEST_DB_ADMIN_URL);
  });
  // Tiền: sau MỌI ca, số dư từng ví phải bằng tổng sổ cái.
  afterEach(async () => {
    const off = await adminSql('SELECT w.merchant_id FROM wallets w WHERE w.balance <> (SELECT coalesce(sum(delta), 0) FROM credit_ledger l WHERE l.merchant_id = w.merchant_id)');
    expect(off.rows).toEqual([]);
  });

  const buy = (h: Record<string, string>, key = Y1, priceCredit = PRICE[key]) => http.post(`/v1/manage/addons/${key}/orders`).set(h).send({ priceCredit });
  const view = async (s: Shop) => (await http.get('/v1/manage/plans').set(s.h).expect(200)).body;
  const order = async (s: Shop) => (await http.get('/v1/manage/addons/order').set(s.h).expect(200)).body.order;
  const balance = async (s: Shop) => (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body.balance;
  const plan = async (s: Shop) => (await adminSql('SELECT plan_key, plan_expires_at FROM merchants WHERE id = $1', [s.merchantId])).rows[0];
  const purchases = async (s: Shop) => (await adminSql(`SELECT delta::int FROM credit_ledger WHERE merchant_id = $1 AND kind = 'addon' ORDER BY created_at`, [s.merchantId])).rows.map((r) => r.delta);
  /** Đặt gói Bán hàng với hạn cách bây giờ `ms`. */
  const give = (s: Shop, ms: number) => adminSql(`UPDATE merchants SET plan_key = 'ban-hang', plan_expires_at = $2 WHERE id = $1`, [s.merchantId, new Date(Date.now() + ms)]);
  const monthsAway = async (at: unknown, months: number) =>
    Math.abs((await adminSql(`SELECT extract(epoch FROM $1::timestamptz - ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(months => $2)) AT TIME ZONE 'Asia/Ho_Chi_Minh')::float AS s`, [at, months])).rows[0].s);
  async function secondShop(a: Shop): Promise<Shop> {
    const r = await http.post('/v1/manage/shops').set({ authorization: a.h.authorization }).send({ shopName: 'Shop B', templateSlug: 'spa' }).expect(201);
    return { ...a, merchantId: r.body.id, appId: r.body.appId, h: { ...a.h, 'x-merchant-id': r.body.id } };
  }
  const banner = (s: Shop) => http.post('/v1/manage/content/banner').set(s.h).send({ title: 'B', data: {} });
  const live = async (s: Shop) => (await http.get('/v1/public/content').query({ merchantId: s.merchantId })).status;

  describe('mua và gia hạn', () => {
    it('S591: thử lại gói 24 tháng trả đúng hạn cũ, không gia hạn lần nữa', async () => {
      const s = await registerShop(http);
      await topUp(http, s, 14_000_000);
      const requestId = randomUUID();
      const send = () => http.post(`/v1/manage/addons/${Y2}/orders`).set(s.h).send({ priceCredit: PRICE[Y2], requestId }).expect(201);
      const first = (await send()).body;
      expect((await send()).body).toEqual(first);
      expect(await purchases(s)).toEqual([-6480]);
      expect(await monthsAway(first.grantedUntil, 24)).toBeLessThan(30);
    });

    it('từ Miễn phí, đủ Credit: trừ đúng tiền, hạn 12 tháng tính từ lúc mua, hạn mức lên ngay', async () => {
      const s = await registerShop(http);
      await topUp(http, s, 4_000_000);
      const before = await view(s);
      expect(before).toMatchObject({ onSale: true, current: { key: 'free', expiresAt: null, locked: false }, overFree: [] });
      expect(before.options.map((o: any) => [o.key, o.months, o.priceCredit])).toEqual([[Y1, 12, 3600], [Y2, 24, 6480]]);
      expect(before.plans.map((p: any) => [p.key, p.limits['items.product'], p.limits['items.branch'], p.limits.storage_bytes])).toEqual([['free', 100, 1, 200 * 1024 ** 2], ['ban-hang', 2000, 3, 5 * 1024 ** 3]]);

      const r = (await buy(s.h).expect(201)).body;
      expect(r.order).toBeNull();
      expect(await monthsAway(r.grantedUntil, 12)).toBeLessThan(30);
      // Ngày hứa trước khi mua đúng với ngày thật.
      expect(Math.abs(Date.parse(before.options[0].newExpiresAt) - Date.parse(r.grantedUntil))).toBeLessThan(30_000);
      expect(await balance(s)).toBe(400);
      expect(await purchases(s)).toEqual([-3600]);
      const sum = (await http.get('/v1/manage/entitlements/summary').set(s.h).expect(200)).body;
      expect(sum.plan).toMatchObject({ key: 'ban-hang', name: 'Bán hàng', locked: false });
      expect(sum.limits.find((l: any) => l.key === 'items.product').quota).toBe(2000);
      expect(sum.grants).toEqual([]);
    });

    it('còn hạn: nối vào ngày hết hạn cũ, không mất ngày nào', async () => {
      const s = await registerShop(http);
      await give(s, 40 * DAY);
      const old = (await plan(s)).plan_expires_at;
      await topUp(http, s, 3_600_000);
      const promised = (await view(s)).options[0].newExpiresAt;
      const { grantedUntil } = (await buy(s.h).expect(201)).body;
      expect(grantedUntil).toBe(promised);
      const want = (await adminSql(`SELECT ($1::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh' + interval '12 months') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS t`, [old])).rows[0].t;
      expect(grantedUntil).toBe(new Date(want).toISOString());
    });

    it('đã hết hạn: tính từ lúc mua và mở khóa sửa ngay', async () => {
      const s = await registerShop(http);
      await give(s, -90 * DAY);
      expect((await banner(s).expect(402)).body.code).toBe('PLAN_EXPIRED');
      await topUp(http, s, 6_480_000);
      const { grantedUntil } = (await buy(s.h, Y2).expect(201)).body;
      expect(await monthsAway(grantedUntil, 24)).toBeLessThan(30);
      await banner(s).expect(201);
    });

    it('vượt 36 tháng: báo trước khi trả tiền, không mở đơn, không trừ tiền', async () => {
      const s = await registerShop(http);
      await give(s, 20 * 30 * DAY); // còn khoảng 20 tháng
      const v = await view(s);
      expect(v.options.map((o: any) => o.newExpiresAt === null)).toEqual([false, true]);
      expect((await buy(s.h, Y2).expect(409)).body.code).toBe('PLAN_TOO_FAR');
      expect(await order(s)).toBeNull();
      await topUp(http, s, 6_480_000);
      expect((await buy(s.h, Y2).expect(409)).body.code).toBe('PLAN_TOO_FAR');
      expect(await balance(s)).toBe(6480);
    });

    it('mua 12 rồi 24 tháng liền nhau vừa đủ 36 tháng; thêm lần nữa thì không', async () => {
      const s = await registerShop(http);
      await topUp(http, s, 20_000_000);
      await buy(s.h, Y1).expect(201);
      expect(await monthsAway((await buy(s.h, Y2).expect(201)).body.grantedUntil, 36)).toBeLessThan(30);
      expect((await buy(s.h, Y1).expect(409)).body.code).toBe('PLAN_TOO_FAR');
      expect(await purchases(s)).toEqual([-3600, -6480]);
    });

    it.each([
      ['cuối tháng 2 năm nhuận', '2028-02-29T10:00:00+07', 12, '2029-02-28T10:00:00+07'],
      ['24 tháng tới năm nhuận', '2026-02-28T10:00:00+07', 24, '2028-02-28T10:00:00+07'],
      // 18:00 giờ UTC ngày 28/02 đã là 01/03 ở Việt Nam.
      ['nửa đêm theo giờ Việt Nam', '2027-03-01T01:00:00+07', 12, '2028-03-01T01:00:00+07'],
      ['cuối tháng 12', '2026-12-31T23:59:00+07', 12, '2027-12-31T23:59:00+07'],
    ])('%s', async (_name, at, months, want) => {
      for (const zone of ['UTC', 'America/New_York', 'Asia/Ho_Chi_Minh']) {
        const r = await adminSql(`SET TIME ZONE '${zone}'; SELECT plan_new_expiry('free', NULL, 'ban-hang', ${months}, '${at}') = '${want}'::timestamptz AS ok`);
        expect((r as unknown as { rows: { ok: boolean }[] }[])[1]!.rows[0]!.ok).toBe(true);
      }
    });
  });

  describe('trả bằng chuyển khoản', () => {
    async function waiting(key = Y1) {
      const s = await registerShop(http);
      const o = (await buy(s.h, key).expect(201)).body.order;
      return { s, o, pay: (amount: number, id?: number) => platformTransfer(http, { content: `CT ${o.payment.content} goi`, amount, id }).expect(200) };
    }

    it('trả đủ: gói bật ngay, một hóa đơn', async () => {
      const { s, o, pay } = await waiting();
      expect(o).toMatchObject({ addonKey: Y1, status: 'pending', remainingVnd: 3_600_000 });
      expect((await plan(s)).plan_key).toBe('free');
      await pay(3_600_000);
      expect(await order(s)).toMatchObject({ id: o.id, status: 'done' });
      expect((await plan(s)).plan_key).toBe('ban-hang');
      expect(await balance(s)).toBe(0);
      expect((await adminSql('SELECT total_vnd::int AS v FROM invoices WHERE merchant_id = $1', [s.merchantId])).rows).toEqual([{ v: 3_600_000 }]);
    });

    it('trả thiếu thì chưa có gói; trả nốt thì có; trả thừa thì dư ở ví', async () => {
      const { s, pay } = await waiting();
      await pay(3_000_000);
      expect(await order(s)).toMatchObject({ status: 'pending', remainingVnd: 600_000, receivedVnd: 3_000_000 });
      expect((await plan(s)).plan_key).toBe('free');
      await pay(700_000);
      expect((await plan(s)).plan_key).toBe('ban-hang');
      expect(await balance(s)).toBe(100);
    });

    it('ngân hàng báo lặp, cùng lúc hay lần lượt: một lần gói, không cộng thêm 12 tháng', async () => {
      const { s, pay } = await waiting();
      await Promise.all([1, 2, 3, 4].map(() => pay(3_600_000, 880_001)));
      await pay(3_600_000, 880_001);
      expect(await purchases(s)).toEqual([-3600]);
      expect(await monthsAway((await plan(s)).plan_expires_at, 12)).toBeLessThan(30);
      expect(await balance(s)).toBe(0);
    });

    it('hai khoản tiền đủ về cùng lúc: mua một lần, khoản kia nằm trong ví', async () => {
      for (let i = 0; i < 4; i++) {
        const { s, pay } = await waiting();
        await Promise.all([pay(3_600_000), pay(3_600_000)]);
        expect(await purchases(s)).toEqual([-3600]);
        expect(await balance(s)).toBe(3600);
      }
    });

    it('hai người bấm cùng lúc, ví đủ một lần: đúng một người mua được', async () => {
      for (let i = 0; i < 4; i++) {
        const s = await registerShop(http);
        const m = await registerShop(http, 'Khác');
        await addMember(s.merchantId, m.userId, 'ADMIN');
        await topUp(http, s, 3_600_000);
        await Promise.all([buy(s.h), buy({ ...m.h, 'x-merchant-id': s.merchantId })]);
        expect(await purchases(s)).toEqual([-3600]);
        expect(await balance(s)).toBe(0);
        // Người bấm sau được mở một đơn chờ tiền, thấy rõ còn phải trả; không bị trừ ngầm.
        expect(await order(s)).toMatchObject({ status: 'pending', remainingVnd: 3_600_000 });
      }
    });

    it.each([
      ['giá đổi', `UPDATE addons SET price_credit = 3000 WHERE key = '${Y1}'`, 'price_changed'],
      ['ngừng bán', `UPDATE addons SET active = false WHERE key = '${Y1}'`, 'addon_gone'],
      ['đơn quá 24 giờ', `UPDATE addon_orders SET expires_at = now() - interval '1 second'`, 'expired'],
    ])('%s rồi tiền mới về: không tự mua, tiền nằm trong ví', async (_name, sql, status) => {
      const { s, pay } = await waiting();
      await adminSql(sql);
      await pay(3_600_000);
      expect((await order(s)).status).toBe(status);
      expect((await plan(s)).plan_key).toBe('free');
      expect(await balance(s)).toBe(3600);
    });

    it('gói được nối dài trong lúc chờ nên tiền về thì vượt 36 tháng: không mua, tiền và hóa đơn vẫn còn', async () => {
      const { s, pay } = await waiting(Y2);
      await give(s, 600 * DAY);
      const before = (await plan(s)).plan_expires_at;
      await pay(6_480_000);
      expect((await order(s)).status).toBe('failed');
      expect((await plan(s)).plan_expires_at).toEqual(before);
      expect(await balance(s)).toBe(6480);
      expect((await adminSql('SELECT 1 FROM invoices WHERE merchant_id = $1', [s.merchantId])).rowCount).toBe(1);
    });

    it('giá gửi lên khác giá đang bán: 409, không trừ', async () => {
      const s = await registerShop(http);
      await topUp(http, s, 4_000_000);
      expect((await buy(s.h, Y1, 1).expect(409)).body.code).toBe('PRICE_CHANGED');
      expect(await balance(s)).toBe(4000);
    });

    it('đang chờ tiền gói 24 tháng mà mua ngay gói 12 tháng: đơn kia đóng, tiền về sau không mua thêm gói', async () => {
      const { s, o, pay } = await waiting(Y2);
      await adminSql(`UPDATE addon_orders SET status = 'cancelled', closed_at = now() WHERE id = $1`, [o.id]);
      await pay(3_600_000);
      await buy(s.h, Y2).expect(201);
      await buy(s.h, Y1).expect(201);
      expect(await order(s)).toBeNull();
      await pay(6_480_000);
      expect(await purchases(s)).toEqual([-3600]);
      expect(await balance(s)).toBe(6480);
    });

    it('quản trị gán tay khoản nạp: gói đang chờ cũng được mua', async () => {
      const { s, o } = await waiting();
      const op = await operator(http);
      await platformTransfer(http, { content: 'mua goi', amount: 3_600_000 }).expect(200);
      const tx = (await http.get('/v1/platform/topups').set(op.h).expect(200)).body[0];
      await http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send({ code: o.payment.content, note: 'x', password: op.password }).expect(200);
      expect((await plan(s)).plan_key).toBe('ban-hang');
    });

    it('cửa hàng đã xóa mà tiền mới về: không mua, tiền còn trong ví', async () => {
      const { s, pay } = await waiting();
      await adminSql(`UPDATE merchants SET status = 'deleted', deleted_at = now() WHERE id = $1`, [s.merchantId]);
      await pay(3_600_000);
      expect((await plan(s)).plan_key).toBe('free');
      expect((await adminSql('SELECT balance::int FROM wallets WHERE merchant_id = $1', [s.merchantId])).rows[0].balance).toBe(3600);
    });
  });

  describe('suất xuất bản và số cửa hàng', () => {
    it('cửa hàng có gói còn hạn không chiếm suất miễn phí, theo cả hai chiều', async () => {
      const a = await registerShop(http, 'Shop A');
      const b = await secondShop(a);
      await give(a, 100 * DAY);
      await publishDraft(http, a.appId, a.h);
      await publishDraft(http, b.appId, b.h);
      await publishDraft(http, a.appId, a.h);
      expect([await live(a), await live(b)]).toEqual([200, 200]);
      // Hai suất cửa hàng miễn phí vẫn còn một, vì A không tính.
      await http.post('/v1/manage/shops').set({ authorization: a.h.authorization }).send({ shopName: 'Shop C', templateSlug: 'spa' }).expect(201);
      const full = await http.post('/v1/manage/shops').set({ authorization: a.h.authorization }).send({ shopName: 'Shop D', templateSlug: 'spa' });
      expect([full.status, full.body.code]).toEqual([422, 'SHOP_LIMIT']);
    });

    it('hết hạn: app khách vẫn mở, nhưng cửa hàng khác muốn xuất bản thì phải hỏi', async () => {
      const a = await registerShop(http, 'Shop A');
      const b = await secondShop(a);
      await give(a, 100 * DAY);
      await publishDraft(http, a.appId, a.h);
      await give(a, -1000);
      expect(await live(a)).toBe(200);
      const revision = (await http.get(`/v1/manage/apps/${b.appId}/draft`).set(b.h).expect(200)).body.revision;
      expect((await http.post(`/v1/manage/apps/${b.appId}/releases`).set(b.h).send({ revision }).expect(409)).body.code).toBe('PUBLISH_REPLACES_SHOP');
    });
  });

  describe('về gói Miễn phí', () => {
    const toFree = (h: Record<string, string>, body: object = {}) => http.post('/v1/manage/plans/free').set(h).send(body);

    it('còn hạn thì không cho; hết hạn thì về, mở khóa, giữ nguyên dữ liệu và chỉ chặn thêm phần vượt', async () => {
      const s = await registerShop(http);
      await publishDraft(http, s.appId, s.h);
      await adminSql(`INSERT INTO content_items (id, merchant_id, kind, title, data) SELECT gen_random_uuid(), $1, 'product', 'SP ' || i, '{"price": 1000}' FROM generate_series(1, 150) i`, [s.merchantId]);
      await give(s, DAY);
      expect((await toFree(s.h).expect(409)).body.code).toBe('PLAN_STILL_ACTIVE');
      expect((await view(s)).overFree).toEqual([]);

      await give(s, -1000);
      const over = (await view(s)).overFree;
      expect(over).toEqual([expect.objectContaining({ key: 'items.product', quota: 100 })]);
      expect(over[0].used).toBeGreaterThanOrEqual(150);
      expect((await toFree(s.h).expect(200)).body.current).toMatchObject({ key: 'free', expiresAt: null, locked: false });
      await banner(s).expect(201);
      expect((await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Mới', data: { price: 1 } }).expect(422)).body.code).toBe('LIMIT_REACHED');
      expect((await adminSql(`SELECT count(*)::int AS n FROM content_items WHERE merchant_id = $1 AND kind = 'product'`, [s.merchantId])).rows[0].n).toBe(over[0].used);
      expect(await live(s)).toBe(200);
      await toFree(s.h).expect(200); // bấm lại không lỗi
    });

    it('đang mở cửa hàng miễn phí khác: phải chọn cửa hàng giữ xuất bản', async () => {
      for (const keep of ['this', 'other'] as const) {
        const a = await registerShop(http, 'Shop A');
        const b = await secondShop(a);
        await give(a, 100 * DAY);
        await publishDraft(http, a.appId, a.h);
        await publishDraft(http, b.appId, b.h);
        await give(a, -1000);
        const asked = await toFree(a.h).expect(409);
        expect(asked.body).toMatchObject({ code: 'PLAN_FREE_ONE_SHOP', message: expect.stringContaining('Shop B') });
        expect((await plan(a)).plan_key).toBe('ban-hang'); // chưa chọn thì chưa đổi gì
        await toFree(a.h, { keep }).expect(200);
        expect([await live(a), await live(b)]).toEqual(keep === 'this' ? [200, 404] : [404, 200]);
      }
      const s = await registerShop(http);
      await toFree(s.h, { keep: 'x' }).expect(400);
    });
  });

  describe('phân quyền', () => {
    it('STAFF chỉ xem; ADMIN mua được nhưng không đưa về Miễn phí; người ngoài không vào được', async () => {
      const s = await registerShop(http);
      const as = async (role: 'ADMIN' | 'STAFF') => {
        const m = await registerShop(http, 'Khác');
        await addMember(s.merchantId, m.userId, role);
        return { ...m.h, 'x-merchant-id': s.merchantId };
      };
      const [staff, admin] = [await as('STAFF'), await as('ADMIN')];
      await http.get('/v1/manage/plans').set(staff).expect(200);
      await buy(staff).expect(403);
      await buy(admin).expect(201);
      await give(s, -1000);
      await http.post('/v1/manage/plans/free').set(staff).send({}).expect(403);
      await http.post('/v1/manage/plans/free').set(admin).send({}).expect(403);
      await http.get('/v1/manage/plans').expect(401);
      const stranger = await registerShop(http, 'Lạ');
      const h = { ...stranger.h, 'x-merchant-id': s.merchantId };
      await http.get('/v1/manage/plans').set(h).expect(403);
      await buy(h).expect(403);
      await http.post('/v1/manage/plans/free').set(h).send({}).expect(403);
    });

    it('tiền của shop A không mua gói cho shop B; role ứng dụng không tự đổi được gói', async () => {
      const a = await registerShop(http, 'A');
      const b = await registerShop(http, 'B');
      await topUp(http, a, 3_600_000);
      expect((await buy(b.h).expect(201)).body.order.status).toBe('pending');
      expect(await order(a)).toBeNull();
      await buy(a.h).expect(201);
      expect([(await plan(a)).plan_key, (await plan(b)).plan_key]).toEqual(['ban-hang', 'free']);

      const c = await appRoleClient();
      try {
        await c.query("SELECT set_config('app.merchant_id', $1, false), set_config('app.user_id', $2, false)", [b.merchantId, a.userId]);
        for (const q of [
          `UPDATE merchants SET plan_key = 'ban-hang'`,
          'UPDATE merchants SET plan_expires_at = NULL',
          `UPDATE addons SET price_credit = 0`,
          `UPDATE plans SET limits = '{}'`,
          `INSERT INTO entitlements (id, merchant_id, key, quota) VALUES (gen_random_uuid(), '${b.merchantId}', 'items.product', 9)`,
          `SELECT * FROM addon_grant('${b.merchantId}', '${Y1}', now())`,
          'SELECT plans_open_sale()',
        ]) await expect(c.query(q)).rejects.toThrow(/permission denied/);
        // A không phải chủ của B.
        await expect(c.query('SELECT shop_plan_to_free()')).rejects.toThrow(/owner only/);
        // Giờ do ứng dụng gửi không kéo dài được hạn gói.
        await c.query("SELECT set_config('app.merchant_id', $1, false)", [b.merchantId]);
        await topUp(http, b, 1_000);
      } finally {
        await c.end();
      }
      await adminSql(`UPDATE addon_orders SET status = 'cancelled', closed_at = now() WHERE merchant_id = $1 AND status = 'pending'`, [b.merchantId]);
      await topUp(http, b, 3_600_000);
      const c2 = await appRoleClient();
      try {
        await c2.query("SELECT set_config('app.merchant_id', $1, false)", [b.merchantId]);
        const until = (await c2.query(`SELECT expires_at FROM claim_addon('${Y1}', '2099-01-01')`)).rows[0].expires_at;
        expect(await monthsAway(until, 12)).toBeLessThan(30);
      } finally {
        await c2.end();
      }
    });

    it('đường nhận tiện ích cũ không bán gói (không có giá người mua đã thấy)', async () => {
      const s = await registerShop(http);
      await topUp(http, s, 4_000_000);
      expect((await http.post(`/v1/manage/addons/${Y1}/claim`).set(s.h).expect(404)).body.code).toBe('ADDON_NOT_FOUND');
      expect(await balance(s)).toBe(4000);
      expect((await http.get('/v1/manage/addons').set(s.h).expect(200)).body.map((x: any) => x.key)).not.toContain(Y1);
    });
  });

  describe('mở bán và hạ mức Miễn phí', () => {
    it('cửa hàng đang có giữ nguyên hạn mức, cửa hàng mới theo mức mới, chạy lại không cấp hai lần', async () => {
      await closeSale();
      const old = await registerShop(http);
      const quota = async (s: Shop) => {
        const l = (await http.get('/v1/manage/entitlements/summary').set(s.h).expect(200)).body.limits;
        return Object.fromEntries(l.map((x: any) => [x.key, x.quota]));
      };
      const before = await quota(old);
      expect([before['items.product'], before['items.branch']]).toEqual([500, 50]);
      expect(await openPlans(TEST_DB_ADMIN_URL)).toBe(1);
      expect(await quota(old)).toEqual(before);
      expect(await openPlans(TEST_DB_ADMIN_URL)).toBe(0);
      expect(await quota(old)).toEqual(before);
      const fresh = await quota(await registerShop(http));
      expect([fresh['items.product'], fresh['items.branch']]).toEqual([100, 1]);
    });

    it('phần cấp bù không chặn việc xóa member chưa có dữ liệu', async () => {
      await closeSale();
      const s = await registerShop(http);
      await openPlans(TEST_DB_ADMIN_URL);
      const op = await operator(http);
      const r = await http.post(`/v1/platform/users/${s.userId}/delete`).set(op.h).send({ email: s.email, reason: 'Xóa tài khoản thử', password: op.password, otp: op.codes.shift() });
      expect([r.status, r.body.code]).toEqual([200, undefined]);
      expect((await adminSql('SELECT 1 FROM merchants WHERE id = $1', [s.merchantId])).rowCount).toBe(0);
    });

    it('mọi mẫu trong Kho mẫu tạo được cửa hàng và nằm trong mức Miễn phí mới', async () => {
      const s = await registerShop(http);
      await unlimitedShops(s.userId);
      for (const { slug } of TEMPLATES) {
        const r = await http.post('/v1/manage/shops').set({ authorization: s.h.authorization }).send({ shopName: 'Thử', templateSlug: slug, importSample: true });
        expect([slug, r.status]).toEqual([slug, 201]);
        const l = (await http.get('/v1/manage/entitlements/summary').set({ ...s.h, 'x-merchant-id': r.body.id }).expect(200)).body.limits;
        expect([slug, l.filter((x: any) => x.used > x.quota)]).toEqual([slug, []]);
      }
    }, 60_000);
  });
});

describe('Công tắc bán gói đang tắt', () => {
  it('không có gói để mua, gọi thẳng API cũng bị từ chối, kể cả khi DB đã mở bán', async () => {
    const app = await createTestApp();
    try {
      await resetDb();
      await openPlans(TEST_DB_ADMIN_URL);
      const http = request(app.getHttpServer());
      const s = await registerShop(http);
      await topUp(http, s, 4_000_000);
      expect((await http.get('/v1/manage/plans').set(s.h).expect(200)).body).toMatchObject({ onSale: false, options: [], plans: [{ key: 'free' }] });
      expect((await http.post(`/v1/manage/addons/${Y1}/orders`).set(s.h).send({ priceCredit: 3600 }).expect(409)).body.code).toBe('PLANS_NOT_ON_SALE');
      expect((await http.get('/v1/manage/wallet').set(s.h).expect(200)).body.balance).toBe(4000);
    } finally {
      await closeSale();
      await resetDb();
      await app.close();
    }
  });

  it('API bật nhưng chưa chạy lệnh mở bán: vẫn không mua được', async () => {
    const app = await createTestApp({ plansOnSale: true });
    try {
      await closeSale();
      const http = request(app.getHttpServer());
      const s = await registerShop(http);
      expect((await http.get('/v1/manage/plans').set(s.h).expect(200)).body).toMatchObject({ onSale: false, options: [] });
      expect((await http.post(`/v1/manage/addons/${Y1}/orders`).set(s.h).send({ priceCredit: 3600 }).expect(404)).body.code).toBe('ADDON_NOT_FOUND');
    } finally {
      await resetDb();
      await app.close();
    }
  });
});
