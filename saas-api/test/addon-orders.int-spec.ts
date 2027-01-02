import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { operator } from './platform-fixture';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { addMember, adminSql, appRoleClient, createTestApp, platformTransfer, registerShop, resetDb, TEST_DB_ADMIN_URL, topUp, waitForLocked, type Shop } from './helpers';

const FIVE_GB = 'storage-5gb'; // 299 Credit
const BRANCH = 'branch-1'; // 499 Credit

describe('Mua tiện ích trả bằng chuyển khoản (S431)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => {
    await resetDb();
    await app.close();
  });
  beforeEach(resetDb);
  // Bảng giá dùng chung cho mọi test: đổi giá hay ngừng bán thì trả lại như cũ.
  afterEach(() => adminSql(`UPDATE addons SET active = true, price_credit = 299 WHERE key = '${FIVE_GB}'`));

  const buy = (h: Record<string, string>, key = FIVE_GB, priceCredit = key === FIVE_GB ? 299 : 499) => http.post(`/v1/manage/addons/${key}/orders`).set(h).send({ priceCredit });
  const current = async (s: Shop) => (await http.get('/v1/manage/addons/order').set(s.h).expect(200)).body.order;
  const cancel = (h: Record<string, string>, id: string) => http.delete('/v1/manage/addons/order').query({ id }).set(h);
  const wallet = async (s: Shop) => (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
  const grants = async (s: Shop) => (await adminSql('SELECT source FROM entitlements WHERE merchant_id = $1 ORDER BY source', [s.merchantId])).rows.map((r) => r.source);
  const invoices = async (s: Shop) => (await adminSql('SELECT total_vnd::int AS vnd FROM invoices WHERE merchant_id = $1 ORDER BY created_at', [s.merchantId])).rows.map((r) => r.vnd);
  const statuses = async (s: Shop) => (await adminSql('SELECT status FROM addon_orders WHERE merchant_id = $1 ORDER BY created_at', [s.merchantId])).rows.map((r) => r.status);
  /** Shop bấm Mua khi ví trống, nhận mã trả tiền. */
  async function waiting(key = FIVE_GB) {
    const s = await registerShop(http);
    const order = (await buy(s.h, key).expect(201)).body.order;
    return { s, order, pay: (amount: number, id?: number) => platformTransfer(http, { content: `CT ${order.payment.content} mua`, amount, id }).expect(200) };
  }
  const as = async (s: Shop, role: 'ADMIN' | 'STAFF') => {
    const m = await registerShop(http, 'Khác');
    await addMember(s.merchantId, m.userId, role);
    return { ...m.h, 'x-merchant-id': s.merchantId };
  };

  it('S591: gửi cùng mã đồng thời hoặc thử lại chỉ trừ ví một lần', async () => {
    const s = await registerShop(http);
    await topUp(http, s, 1_000_000);
    const requestId = randomUUID();
    const send = (key = FIVE_GB, priceCredit = 299) =>
      http.post(`/v1/manage/addons/${key}/orders`).set(s.h).send({ priceCredit, requestId });
    await send(FIVE_GB, 1).expect(409);
    const [a, b] = await Promise.all([send().expect(201), send().expect(201)]);
    expect(a.body.grantedUntil).toEqual(expect.any(String));
    expect(b.body).toEqual(a.body);
    expect((await send().expect(201)).body).toEqual(a.body);
    expect((await send(BRANCH, 499).expect(409)).body.code).toBe('REQUEST_REUSED');
    expect((await wallet(s)).balance).toBe(701);
    expect((await wallet(s)).ledger.filter((l: any) => l.kind === 'addon')).toHaveLength(1);
  });

  it('S591: mã theo cửa hàng, trả đúng đơn chờ và vẫn gọi được hàm cũ', async () => {
    const a = await registerShop(http);
    const b = await registerShop(http, 'Khác');
    const requestId = randomUUID();
    const send = (s: Shop) => http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h).send({ priceCredit: 299, requestId }).expect(201);
    const first = (await send(a)).body;
    expect((await send(a)).body).toEqual(first);
    expect((await send(b)).body.order.id).not.toBe(first.order.id);
    const other = (await buy(b.h, BRANCH).expect(201)).body.order;
    expect((await send(b)).body.order).toMatchObject({ addonKey: FIVE_GB, status: 'replaced', payment: null });
    expect((await current(b)).id).toBe(other.id);
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.merchant_id', $1, false)", [a.merchantId]);
      expect((await c.query('SELECT * FROM addon_order_requests')).rows).toHaveLength(1);
      expect((await c.query('SELECT * FROM addon_order_open($1, 299, now(), true)', [FIVE_GB])).rows[0].order_id).toBe(first.order.id);
    } finally {
      await c.end();
    }
  });

  it('S594: chỉ xin mã chuyển khoản khi ví vừa đủ thì phải xác nhận lại', async () => {
    const s = await registerShop(http);
    const requestId = randomUUID();
    const send = (paymentMethod: string) => http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h)
      .send({ priceCredit: 299, paymentMethod, requestId });
    expect((await wallet(s)).balance).toBe(0);
    await topUp(http, s, 299_000);
    expect((await send('bank').expect(409)).body.code).toBe('PAYMENT_CHANGED');
    expect((await wallet(s)).balance).toBe(299);
    expect(await grants(s)).toEqual([]);
    expect(await statuses(s)).toEqual([]);
    const paid = (await send('wallet').expect(201)).body;
    expect(paid.grantedUntil).toEqual(expect.any(String));
    expect((await wallet(s)).balance).toBe(0);
    expect((await send('bank').expect(201)).body).toEqual(paid);
  });

  it('trả đủ: tự cộng Credit, lập hóa đơn, trừ Credit và cấp tiện ích, không cần bấm gì', async () => {
    const { s, order, pay } = await waiting();
    expect(order).toMatchObject({ addonKey: FIVE_GB, name: expect.any(String), status: 'pending', priceCredit: 299, remainingVnd: 299_000, receivedVnd: 0, grantedUntil: null });
    expect(order.payment).toMatchObject({ bankCode: 'MBBank', accountNumber: '9999988888', content: (await wallet(s)).topupCode });
    expect(order.payment.qrUrl).toContain('amount=299000');
    expect(new Date(order.expiresAt).getTime() - Date.now()).toBeGreaterThan(23.9 * 3600_000);

    await pay(299_000);
    const done = await current(s);
    expect(done).toMatchObject({ id: order.id, status: 'done', payment: null });
    expect(new Date(done.grantedUntil).getTime() - Date.now()).toBeGreaterThan(360 * 86400_000);
    expect(await grants(s)).toEqual([`addon:${FIVE_GB}`]);
    expect(await invoices(s)).toEqual([299_000]);
    const w = await wallet(s);
    expect(w.balance).toBe(0);
    expect(w.ledger.map((l: any) => [l.kind, l.delta]).sort()).toEqual([['addon', -299], ['topup', 299]]);
  });

  it('chỉ đòi phần còn thiếu khi ví đã có một ít', async () => {
    const s = await registerShop(http);
    await topUp(http, s, 20_000);
    const order = (await buy(s.h).expect(201)).body.order;
    expect(order.remainingVnd).toBe(279_000);
    expect(order.payment.qrUrl).toContain('amount=279000');
    await platformTransfer(http, { content: order.payment.content, amount: 279_000 }).expect(200);
    expect((await current(s)).status).toBe('done');
    expect((await wallet(s)).balance).toBe(0);
  });

  it('trả thiếu thì vẫn chờ và đòi đúng phần còn lại; trả thêm cho đủ thì mua', async () => {
    const { s, order, pay } = await waiting();
    await pay(100_000);
    const left = await current(s);
    expect(left).toMatchObject({ id: order.id, status: 'pending', remainingVnd: 199_000, receivedVnd: 100_000 });
    expect(left.payment.qrUrl).toContain('amount=199000');
    expect(await grants(s)).toEqual([]);
    await pay(199_000);
    expect((await current(s)).status).toBe('done');
    expect(await invoices(s)).toEqual([100_000, 199_000]);
  });

  it('trả thừa thì phần dư nằm trong ví', async () => {
    const { s, pay } = await waiting();
    await pay(350_500);
    expect((await current(s)).status).toBe('done');
    expect((await wallet(s)).balance).toBe(51);
  });

  it('ngân hàng báo lặp, tuần tự hay cùng lúc, chỉ mua một lần', async () => {
    const { s, pay } = await waiting();
    await Promise.all([1, 2, 3, 4].map(() => pay(299_000, 777_001)));
    await pay(299_000, 777_001);
    expect(await grants(s)).toEqual([`addon:${FIVE_GB}`]);
    expect((await wallet(s)).balance).toBe(0);
  });

  it('hai khoản tiền về cùng lúc: cộng đủ cả hai, mua một lần', async () => {
    for (let i = 0; i < 5; i++) {
      const { s, pay } = await waiting();
      await Promise.all([pay(299_000), pay(299_000)]);
      expect(await grants(s)).toEqual([`addon:${FIVE_GB}`]);
      expect((await wallet(s)).balance).toBe(299);
      // Hai nửa cũng phải ra đúng một lần mua.
      const other = await waiting();
      await Promise.all([other.pay(150_000), other.pay(149_000)]);
      expect(await grants(other.s)).toEqual([`addon:${FIVE_GB}`]);
      expect((await wallet(other.s)).balance).toBe(0);
    }
  });

  it('giá đổi sau khi bấm thì không tự mua, tiền nằm trong ví', async () => {
    const { s, order, pay } = await waiting();
    await adminSql(`UPDATE addons SET price_credit = 99 WHERE key = $1`, [FIVE_GB]);
    expect(await current(s)).toMatchObject({ id: order.id, status: 'price_changed', payment: null });
    await pay(299_000);
    expect(await current(s)).toMatchObject({ status: 'price_changed', grantedUntil: null });
    expect(await grants(s)).toEqual([]);
    expect((await wallet(s)).balance).toBe(299);
    expect((await buy(s.h).expect(409)).body.code).toBe('PRICE_CHANGED');
    expect((await buy(s.h, FIVE_GB, 99).expect(201)).body).toMatchObject({ grantedUntil: expect.any(String), order: null });
    expect((await wallet(s)).balance).toBe(200);
  });

  it('tiện ích ngừng bán giữa chừng thì tiền nằm trong ví', async () => {
    const { s, pay } = await waiting();
    await adminSql(`UPDATE addons SET active = false WHERE key = $1`, [FIVE_GB]);
    await pay(299_000);
    expect((await current(s)).status).toBe('addon_gone');
    expect(await grants(s)).toEqual([]);
    expect((await wallet(s)).balance).toBe(299);
    expect((await buy(s.h).expect(404)).body.code).toBe('ADDON_NOT_FOUND');
  });

  it.each([
    ["price_credit = 99", 'price_changed'],
    ["active = false", 'addon_gone'],
  ])('S605: %s rồi bán lại như cũ vẫn đóng đơn', async (change, status) => {
    const { s, order, pay } = await waiting();
    const other = await waiting(BRANCH);
    // Lưu cài đặt vô hiệu rồi bật lại trước khi khách tải lại hoặc chuyển tiền.
    await adminSql(`UPDATE addons SET ${change} WHERE key = '${FIVE_GB}'`);
    await adminSql('UPDATE addons SET price_credit = 299, active = true WHERE key = $1', [FIVE_GB]);
    expect(await statuses(s)).toEqual([status]);
    expect(await current(s)).toMatchObject({ id: order.id, status, payment: null });
    expect(await current(other.s)).toMatchObject({ id: other.order.id, status: 'pending' });
    await pay(299_000);
    const result = await http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h)
      .send({ priceCredit: 299, paymentMethod: 'pending-wallet', pendingOrderId: order.id }).expect(201);
    expect(result.body.order).toMatchObject({ id: order.id, status, grantedUntil: null });
    expect(await grants(s)).toEqual([]);
    expect((await wallet(s)).balance).toBe(299);
  });

  it('S605: webhook đang đợi khóa danh mục không mua lại đơn đã đóng', async () => {
    const { s, order, pay } = await waiting();
    const catalog = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await catalog.connect();
    let transfer: Promise<unknown> | undefined;
    try {
      await catalog.query('BEGIN');
      await catalog.query('UPDATE addons SET price_credit = 99 WHERE key = $1', [FIVE_GB]);
      transfer = pay(299_000).then((response) => response);
      await waitForLocked(1);
      await catalog.query('UPDATE addons SET price_credit = 299 WHERE key = $1', [FIVE_GB]);
      await catalog.query('COMMIT');
      await transfer;
    } finally {
      await catalog.end();
      await transfer?.catch(() => undefined);
    }
    expect(await current(s)).toMatchObject({ id: order.id, status: 'price_changed', grantedUntil: null });
    expect(await grants(s)).toEqual([]);
    expect((await wallet(s)).balance).toBe(299);
  });

  it('S605: chỉ xác nhận đúng đơn chờ và trừ ví một lần, kể cả khi tiền chuyển khoản cũng về', async () => {
    const { s, order, pay } = await waiting();
    const other = await waiting();
    const confirm = (shop: Shop = s) => http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(shop.h)
      .send({ priceCredit: 299, paymentMethod: 'pending-wallet', pendingOrderId: order.id });
    await adminSql('UPDATE wallets SET balance = 299 WHERE merchant_id = ANY($1::uuid[])', [[s.merchantId, other.s.merchantId]]);
    expect(await current(s)).toMatchObject({ id: order.id, status: 'pending', remainingVnd: 0, payment: null });
    await confirm(other.s).expect(404);
    expect((await wallet(other.s)).balance).toBe(299);
    const [first, second] = await Promise.all([confirm().expect(201), confirm().expect(201), pay(299_000)]);
    for (const result of [first, second]) {
      expect(result.body.order).toMatchObject({ id: order.id, status: 'done', grantedUntil: expect.any(String) });
    }
    expect(await grants(s)).toEqual([`addon:${FIVE_GB}`]);
    expect((await wallet(s)).balance).toBe(299);
  });

  it('S605: nếu số dư giảm trong lúc xác nhận thì giữ đơn cũ và trả mã cho phần còn thiếu', async () => {
    const { s, order } = await waiting();
    const result = await http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h)
      .send({ priceCredit: 299, paymentMethod: 'pending-wallet', pendingOrderId: order.id }).expect(201);
    expect(result.body.order).toMatchObject({
      id: order.id, status: 'pending', remainingVnd: 299_000, payment: { content: order.payment.content },
    });
    expect(await grants(s)).toEqual([]);
  });

  it('đơn quá 24 giờ rồi tiền mới về: tiền nằm trong ví, mua lại được', async () => {
    const { s, pay } = await waiting();
    await adminSql(`UPDATE addon_orders SET expires_at = now() - interval '1 second' WHERE merchant_id = $1`, [s.merchantId]);
    expect(await current(s)).toMatchObject({ status: 'expired', payment: null });
    await pay(299_000);
    expect((await current(s)).status).toBe('expired');
    expect(await grants(s)).toEqual([]);
    expect((await wallet(s)).balance).toBe(299);
    expect((await buy(s.h).expect(201)).body.grantedUntil).toBeTruthy();
  });

  it('đơn đã hủy rồi tiền mới về: không tự mua; hủy đơn đã xong thì không đổi gì', async () => {
    const { s, order, pay } = await waiting();
    expect((await cancel(s.h, order.id).expect(200)).body).toEqual({ order: null });
    await pay(299_000);
    expect(await current(s)).toBeNull();
    expect(await grants(s)).toEqual([]);
    expect((await wallet(s)).balance).toBe(299);

    const second = await waiting();
    await second.pay(299_000);
    expect((await cancel(second.s.h, second.order.id).expect(200)).body.order).toMatchObject({ id: second.order.id, status: 'done' });
    expect(await grants(second.s)).toEqual([`addon:${FIVE_GB}`]);
  });

  it('hủy và tiền về cùng lúc: hoặc mua xong, hoặc còn nguyên tiền', async () => {
    for (let i = 0; i < 8; i++) {
      const { s, order, pay } = await waiting();
      await Promise.all([pay(299_000), cancel(s.h, order.id).expect(200)]);
      const bought = (await grants(s)).length === 1;
      expect([await statuses(s), (await wallet(s)).balance]).toEqual(bought ? [['done'], 0] : [['cancelled'], 299]);
    }
  });

  it('hai người cùng bấm một món thì dùng chung một đơn; món khác thì thay đơn cũ', async () => {
    const s = await registerShop(http);
    const second = await as(s, 'ADMIN');
    const [a, b] = await Promise.all([buy(s.h).expect(201), buy(second).expect(201)]);
    expect(a.body.order.id).toBe(b.body.order.id);
    expect(await statuses(s)).toEqual(['pending']);

    const other = (await buy(second, BRANCH).expect(201)).body.order;
    expect(await statuses(s)).toEqual(['replaced', 'pending']);
    expect(await current(s)).toMatchObject({ id: other.id, addonKey: BRANCH, remainingVnd: 499_000 });
    // Người kia còn mở đơn cũ và bấm Hủy: đơn mới không bị đụng tới.
    expect((await cancel(s.h, a.body.order.id).expect(200)).body.order.id).toBe(other.id);

    await Promise.all([buy(s.h), buy(second, BRANCH), buy(s.h, BRANCH), buy(second)]);
    expect((await statuses(s)).filter((x) => x === 'pending')).toHaveLength(1);
    expect((await current(s)).status).toBe('pending');
  });

  it('đủ Credit thì mua ngay; mua ngay đúng món đang chờ thì tiền về sau không mua lần nữa', async () => {
    const s = await registerShop(http);
    const order = (await buy(s.h, BRANCH).expect(201)).body.order;
    await topUp(http, s, 299_000);
    // Ví có 299, chưa đủ cho món đang chờ; mua món khác thì đơn chờ vẫn còn và đòi lại đủ tiền.
    expect((await buy(s.h).expect(201)).body).toEqual({ grantedUntil: expect.any(String), order: null });
    expect(await current(s)).toMatchObject({ id: order.id, status: 'pending', remainingVnd: 499_000 });

    // Quản trị cộng tay 499 Credit, chủ tiệm bấm mua ngay.
    await adminSql('UPDATE wallets SET balance = 499 WHERE merchant_id = $1', [s.merchantId]);
    await buy(s.h, BRANCH).expect(201);
    expect((await current(s)).status).toBe('done');
    await platformTransfer(http, { content: order.payment.content, amount: 499_000 }).expect(200);
    expect(await grants(s)).toEqual([`addon:${BRANCH}`, `addon:${FIVE_GB}`]);
    expect((await wallet(s)).balance).toBe(499);
  });

  it('bước mua bị lỗi thì tiền nạp và hóa đơn vẫn còn, đơn báo lỗi', async () => {
    const { s, pay } = await waiting();
    // Giả một lỗi bất ngờ lúc cấp quyền lợi.
    await adminSql('ALTER TABLE entitlements ADD CONSTRAINT test_boom CHECK (false) NOT VALID');
    try {
      await pay(299_000);
    } finally {
      await adminSql('ALTER TABLE entitlements DROP CONSTRAINT test_boom');
    }
    expect((await current(s)).status).toBe('failed');
    expect(await grants(s)).toEqual([]);
    expect(await invoices(s)).toEqual([299_000]);
    const w = await wallet(s);
    expect(w.balance).toBe(299);
    expect(w.ledger.map((l: any) => l.kind)).toEqual(['topup']);
  });

  it('quản trị gán tay khoản nạp ghi sai nội dung thì đơn đang chờ cũng được mua', async () => {
    const { s, order } = await waiting();
    const op = await operator(http);
    await platformTransfer(http, { content: 'mua dung luong', amount: 300_000 }).expect(200);
    const tx = (await http.get('/v1/platform/topups').set(op.h).expect(200)).body[0];
    const r = await http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send({ code: order.payment.content, note: 'x', password: op.password }).expect(200);
    expect(r.body.balance).toBe(1);
    expect((await current(s)).status).toBe('done');
  });

  it('chưa xác minh email thì không mở được đơn; người chưa xác minh xem đơn không thấy số tài khoản', async () => {
    const s = await registerShop(http, 'Chưa xác minh', undefined, undefined, { verified: false });
    expect((await buy(s.h).expect(403)).body.code).toBe('EMAIL_NOT_VERIFIED');
    expect(await statuses(s)).toEqual([]);

    const { s: shop, order } = await waiting();
    const guest = await registerShop(http, 'Khách', undefined, undefined, { verified: false });
    await addMember(shop.merchantId, guest.userId, 'ADMIN');
    const h = { ...guest.h, 'x-merchant-id': shop.merchantId };
    const seen = await http.get('/v1/manage/addons/order').set(h).expect(200);
    expect(seen.body.order).toMatchObject({ id: order.id, payment: null });
    expect(seen.text).not.toContain(order.payment.content);
  });

  it('STAFF và người ngoài không mua, không xem, không hủy được; giá gửi lên sai dạng thì 400', async () => {
    const { s, order } = await waiting();
    const staff = await as(s, 'STAFF');
    await buy(staff).expect(403);
    await http.get('/v1/manage/addons/order').set(staff).expect(403);
    await cancel(staff, order.id).expect(403);
    await http.get('/v1/manage/addons/order').expect(401);
    const stranger = await registerShop(http, 'Lạ');
    await buy({ ...stranger.h, 'x-merchant-id': s.merchantId }).expect(403);
    for (const body of [{}, { priceCredit: '299' }, { priceCredit: 1.5 }, { priceCredit: -1 }]) await http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h).send(body).expect(400);
    await cancel(s.h, 'abc').expect(400);
    expect((await current(s)).status).toBe('pending');
  });

  it('chéo shop: không thấy, không hủy được đơn của shop khác; tiền chỉ mua cho shop có mã nạp', async () => {
    const a = await waiting();
    const b = await waiting(BRANCH);
    expect((await cancel(b.s.h, a.order.id).expect(200)).body.order.id).toBe(b.order.id);
    expect((await current(a.s)).status).toBe('pending');
    await a.pay(299_000);
    expect([await grants(a.s), await grants(b.s)]).toEqual([[`addon:${FIVE_GB}`], []]);

    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.merchant_id', $1, false)", [b.s.merchantId]);
      expect((await c.query('SELECT id FROM addon_orders')).rows).toEqual([{ id: b.order.id }]);
      await c.query('SELECT addon_order_cancel($1)', [a.order.id]);
      for (const q of [
        "UPDATE addon_orders SET status = 'done'",
        'DELETE FROM addon_orders',
        `INSERT INTO addon_orders (merchant_id, addon_key, price_credit, due_credit, expires_at) VALUES ('${b.s.merchantId}', '${FIVE_GB}', 1, 1, now())`,
        `SELECT addon_order_settle('${b.s.merchantId}')`,
        `SELECT * FROM addon_grant('${b.s.merchantId}', '${FIVE_GB}', now())`,
        `SELECT wallet_credit_tx(gen_random_uuid(), '${b.s.merchantId}', 10, 'x', 'x')`,
      ]) await expect(c.query(q)).rejects.toThrow(/permission denied/);
      await c.query("SELECT set_config('app.merchant_id', '', false)");
      await expect(c.query(`SELECT * FROM addon_order_open('${FIVE_GB}', 299, now(), true)`)).rejects.toThrow(/no merchant/);
    } finally {
      await c.end();
    }
  });

  it('cửa hàng đã xóa mà tiền mới về: không mua thêm', async () => {
    const { s, pay } = await waiting();
    await adminSql(`UPDATE merchants SET status = 'deleted', deleted_at = now() WHERE id = $1`, [s.merchantId]);
    await pay(299_000);
    expect(await grants(s)).toEqual([]);
    expect((await adminSql('SELECT balance::int FROM wallets WHERE merchant_id = $1', [s.merchantId])).rows[0].balance).toBe(299);
  });
});

describe('Nền tảng nhận bằng VietinBank có số VA', () => {
  it('mã mua tiện ích dùng số VA và có SEVQR như mã nạp ví; tiền về số VA thì tự mua', async () => {
    const app = await createTestApp({ platformBank: { bankCode: 'VietinBank', vaNumber: 'VA999' } });
    try {
      await resetDb();
      const http = request(app.getHttpServer());
      const s = await registerShop(http);
      const { payment } = (await http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h).send({ priceCredit: 299 }).expect(201)).body.order;
      const wallet = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
      expect(payment).toMatchObject({ accountNumber: 'VA999', content: `SEVQR ${wallet.topupCode}` });
      expect(payment.content).toBe(wallet.topup.content);
      const qr = new URL(payment.qrUrl).searchParams;
      expect([qr.get('acc'), qr.get('des'), qr.get('amount')]).toEqual(['VA999', payment.content, '299000']);
      await platformTransfer(http, { content: payment.content, amount: 299_000, accountNumber: 'VA999' }).expect(200);
      expect((await http.get('/v1/manage/addons/order').set(s.h).expect(200)).body.order).toMatchObject({ id: expect.any(String), status: 'done' });
    } finally {
      await app.close();
    }
  });
});

describe('Nền tảng chưa mở nhận chuyển khoản', () => {
  it('nói rõ chưa mua được, không tạo đơn', async () => {
    const app = await createTestApp({ wallet: false });
    try {
      await resetDb();
      const http = request(app.getHttpServer());
      const s = await registerShop(http);
      const r = await http.post(`/v1/manage/addons/${FIVE_GB}/orders`).set(s.h).send({ priceCredit: 299 }).expect(409);
      expect(r.body).toMatchObject({ code: 'TOPUP_UNAVAILABLE', message: expect.stringContaining('chưa mở nạp tiền') });
      expect((await http.get('/v1/manage/addons/order').set(s.h).expect(200)).body).toEqual({ order: null });
    } finally {
      await app.close();
    }
  });
});
