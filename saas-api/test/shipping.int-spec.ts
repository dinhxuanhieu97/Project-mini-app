import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ManageOrder, ManageShipping, OrderQuote, OrderReceipt } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, addMember, adminSql, appRoleClient, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

const ADDRESS = '12 Lê Lợi, Quận 1';
const LAN = { name: 'Trần Lan', phone: '0901234567' };

describe('Phí giao và nhận tại cửa hàng (S193)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  type Open = Shop & { productId: string };
  async function openShop(price = 100000): Promise<Open> {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    const p = await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Serum', data: { price } }).expect(201);
    return { ...s, productId: p.body.id };
  }
  const branch = async (s: Shop, title = 'Quận 1', extra: object = {}) =>
    (await http.post('/v1/manage/content/branch').set(s.h).send({ title, data: { address: '12 Nguyễn Huệ' }, ...extra }).expect(201)).body.id as string;
  const setShipping = (s: Shop, body: object) => http.put('/v1/manage/shipping').set(s.h).send({ delivery: true, pickup: false, ...body });
  const getShipping = (s: Shop) => http.get('/v1/manage/shipping').set(s.h);
  const items = (s: Open, quantity = 1) => [{ productId: s.productId, quantity }];
  const quote = (s: Open, body: object = {}) => http.post('/v1/public/orders/quote').query({ merchantId: s.merchantId }).send({ items: items(s), ...body });
  const place = (s: Open, expectedTotal: number, body: object = {}) =>
    http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: randomUUID(), items: items(s), customer: { ...LAN, address: ADDRESS }, expectedTotal, ...body });
  const orders = async (s: Shop) => (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items as any[];

  describe('cài đặt', () => {
    it('chưa cài thì như trước: chỉ giao tận nơi, chưa có phí', async () => {
      const s = await openShop();
      const r = (await getShipping(s).expect(200)).body;
      expect(ManageShipping.strict().safeParse(r).success).toBe(true);
      expect(r).toEqual({ fee: null, freeFrom: null, delivery: true, pickup: false, visibleBranches: 0 });
    });

    it('lưu, đọc lại, đếm chi nhánh khách đang thấy', async () => {
      const s = await openShop();
      await branch(s);
      await branch(s, 'Kho', { visible: false });
      const want = { fee: 15000, freeFrom: 300000, delivery: true, pickup: true };
      expect((await setShipping(s, want).expect(200)).body).toEqual({ ...want, visibleBranches: 1 });
      await setShipping(s, { ...want, fee: 20000 }).expect(200);
      expect((await getShipping(s)).body).toEqual({ ...want, fee: 20000, visibleBranches: 1 });
    });

    it('từ chối: tắt cả hai cách, số âm, số lẻ, có mốc miễn phí mà không có phí, trường lạ', async () => {
      const s = await openShop();
      for (const bad of [{ delivery: false, pickup: false }, { fee: -1 }, { fee: 1.5 }, { fee: 10_000_001 }, { fee: 15000, freeFrom: 0 }, { freeFrom: 300000 }, { fee: 0, freeFrom: 300000 }, { la: 1 }]) {
        await setShipping(s, bad).expect(400);
      }
      expect((await setShipping(s, { delivery: false, pickup: false })).body.issues[0].message).toContain('ít nhất một cách');
    });

    it('STAFF xem được, không sửa được; shop khác không đọc, không sửa được', async () => {
      const a = await openShop();
      const b = await openShop();
      await setShipping(a, { fee: 15000 }).expect(200);
      await addMember(a.merchantId, b.userId, 'STAFF');
      const staff = { ...b, h: { ...b.h, 'x-merchant-id': a.merchantId } };
      expect((await getShipping(staff).expect(200)).body.fee).toBe(15000);
      await setShipping(staff, { fee: 1 }).expect(403);
      expect((await getShipping(b)).body.fee).toBeNull();
      await setShipping(b, { fee: 9000 }).expect(200);
      expect((await getShipping(a)).body.fee).toBe(15000);
      const other = await registerShop(http);
      await getShipping({ ...other, h: { ...other.h, 'x-merchant-id': a.merchantId } }).expect(403);
      await http.get('/v1/manage/shipping').expect(401);

      const c = await appRoleClient();
      try {
        expect((await c.query('SELECT 1 FROM shipping_settings')).rowCount).toBe(0);
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.merchant_id', $1, true)", [b.merchantId]);
        expect((await c.query('SELECT fee FROM shipping_settings')).rows).toEqual([{ fee: '9000' }]);
        await expect(c.query('INSERT INTO shipping_settings (merchant_id, fee) VALUES ($1, 1)', [a.merchantId])).rejects.toThrow(/row-level security/);
        await c.query('ROLLBACK');
        await expect(c.query('DELETE FROM shipping_settings')).rejects.toThrow(/permission denied/);
      } finally {
        await c.end();
      }
    });
  });

  describe('xem trước tiền (quote)', () => {
    it('không cài gì: chỉ có giao tận nơi, không có phí, không ghi gì vào DB', async () => {
      const s = await openShop();
      const r = (await quote(s).expect(200)).body;
      expect(OrderQuote.strict().safeParse(r).success).toBe(true);
      expect(r).toEqual({
        methods: ['delivery'], fulfillment: 'delivery', subtotal: 100000, discount: 0, total: 100000, notices: [],
        lines: [{ productId: s.productId, name: 'Serum', price: 100000, quantity: 1 }],
      });
      expect((await adminSql('SELECT (SELECT count(*) FROM orders)::int AS o, (SELECT count(*) FROM customers)::int AS c')).rows[0]).toEqual({ o: 0, c: 0 });
    });

    it('cách nhận shop không mở thì trả cách còn lại kèm lời báo', async () => {
      const s = await openShop();
      await setShipping(s, { fee: 15000 }).expect(200);
      const back = (await quote(s, { fulfillment: 'pickup' }).expect(200)).body;
      expect(back).toMatchObject({ fulfillment: 'delivery', methods: ['delivery'], total: 115000 });
      expect(back.notices[0]).toContain('tới lấy');
      await setShipping(s, { delivery: false, pickup: true }).expect(200);
      expect((await quote(s).expect(200)).body).toMatchObject({ fulfillment: 'pickup', methods: ['pickup'], shippingFee: 0, total: 100000, notices: [] });
    });

    it('lỗi: món không còn bán, dữ liệu sai, shop chưa xuất bản; hàng của shop khác', async () => {
      const s = await openShop();
      const other = await openShop();
      expect((await quote(s, { items: items(other) }).expect(409)).body.code).toBe('ITEM_UNAVAILABLE');
      await quote(s, { items: [] }).expect(400);
      await quote(s, { fulfillment: 'ship' }).expect(400);
      const draft = await registerShop(http);
      await quote({ ...draft, productId: s.productId }).expect(404);
    });
  });

  it('số của quote luôn bằng số của đơn và số trong DB', async () => {
    const s = await openShop(120000);
    const b = await branch(s);
    for (const rule of [{ fee: null }, { fee: 0 }, { fee: 15000 }, { fee: 15000, freeFrom: 240000 }]) {
      await setShipping(s, { ...rule, pickup: true }).expect(200);
      for (const fulfillment of ['delivery', 'pickup']) {
        for (const quantity of [1, 2, 3]) {
          const q = (await quote(s, { items: items(s, quantity), fulfillment }).expect(200)).body;
          const customer = fulfillment === 'pickup' ? LAN : { ...LAN, address: ADDRESS };
          const r = (await place(s, q.total, { items: items(s, quantity), customer, fulfillment, ...(fulfillment === 'pickup' ? { branchId: b } : {}) }).expect(201)).body;
          expect(OrderReceipt.strict().safeParse(r).success).toBe(true);
          for (const k of ['subtotal', 'discount', 'shippingFee', 'total', 'fulfillment']) expect(r[k]).toEqual(q[k]);
        }
      }
    }
    const bad = await adminSql('SELECT 1 FROM orders WHERE total <> subtotal - discount + COALESCE(shipping_fee, 0)');
    expect(bad.rowCount).toBe(0);
    expect((await adminSql('SELECT count(*)::int AS n FROM orders')).rows[0].n).toBe(24);
  });

  it('phí vừa đổi: từ chối số cũ, không tạo đơn', async () => {
    const s = await openShop();
    await setShipping(s, { fee: 15000 }).expect(200);
    const { total } = (await quote(s)).body;
    await setShipping(s, { fee: 25000 }).expect(200);
    expect((await place(s, total, { fulfillment: 'delivery' }).expect(409)).body.code).toBe('PRICE_CHANGED');
    expect(await orders(s)).toHaveLength(0);
    await place(s, 125000, { fulfillment: 'delivery' }).expect(201);
    // Đổi phí sau đó không làm đổi đơn đã đặt.
    await setShipping(s, { fee: 0 }).expect(200);
    expect((await orders(s))[0]).toMatchObject({ subtotal: 100000, shippingFee: 25000, total: 125000 });
  });

  describe('nhận tại cửa hàng', () => {
    it('chép tên và địa chỉ chi nhánh; không lưu địa chỉ khách', async () => {
      const s = await openShop();
      const b = await branch(s);
      await setShipping(s, { fee: 15000, pickup: true }).expect(200);
      const r = (await place(s, 100000, { fulfillment: 'pickup', branchId: b }).expect(201)).body;
      expect(r.pickupBranch).toEqual({ name: 'Quận 1', address: '12 Nguyễn Huệ' });
      await http.delete(`/v1/manage/content/branch/${b}`).set(s.h).expect(204);
      const [o] = await orders(s);
      expect(ManageOrder.safeParse(o).success).toBe(true);
      expect(o).toMatchObject({ fulfillment: 'pickup', shippingFee: 0, total: 100000, pickupBranch: { name: 'Quận 1', address: '12 Nguyễn Huệ' }, customer: LAN });
      expect(o.customer.address).toBeUndefined();
    });

    it('phải chọn chi nhánh đang hiện của chính shop; chưa có chi nhánh thì vẫn đặt được', async () => {
      const s = await openShop();
      const other = await openShop();
      const foreign = await branch(other);
      await setShipping(s, { pickup: true }).expect(200);
      expect((await place(s, 100000, { fulfillment: 'pickup', customer: LAN }).expect(201)).body.pickupBranch).toBeUndefined();
      const hidden = await branch(s, 'Kho', { visible: false });
      await branch(s);
      for (const branchId of [undefined, hidden, foreign]) {
        expect((await place(s, 100000, { fulfillment: 'pickup', customer: LAN, branchId }).expect(409)).body.code).toBe('BRANCH_UNAVAILABLE');
      }
    });

    it('shop không mở cách đó thì từ chối; giao tận nơi thiếu địa chỉ thì báo đúng ô', async () => {
      const s = await openShop();
      expect((await place(s, 100000, { fulfillment: 'pickup', customer: LAN }).expect(409)).body.code).toBe('FULFILLMENT_UNAVAILABLE');
      const r = await place(s, 100000, { fulfillment: 'delivery', customer: LAN }).expect(400);
      expect(r.body.issues[0]).toMatchObject({ path: ['customer', 'address'], message: 'Nhập địa chỉ nhận hàng' });
      await setShipping(s, { delivery: false, pickup: true }).expect(200);
      expect((await place(s, 100000, { fulfillment: 'delivery' }).expect(409)).body.code).toBe('FULFILLMENT_UNAVAILABLE');
    });

    it('không có bước Đang giao', async () => {
      const s = await openShop();
      await setShipping(s, { pickup: true }).expect(200);
      await place(s, 100000, { fulfillment: 'pickup', customer: LAN }).expect(201);
      const id = (await orders(s))[0].id;
      const to = (status: string) => http.put(`/v1/manage/orders/${id}/status`).set(s.h).send({ status });
      await to('confirmed').expect(200);
      expect((await to('shipping').expect(409)).body.code).toBe('INVALID_TRANSITION');
      await to('done').expect(200);
    });
  });

  describe('tương thích Mini App bản cũ (không gửi fulfillment)', () => {
    it('shop chưa cài phí: như trước', async () => {
      const s = await openShop();
      const r = (await place(s, 100000).expect(201)).body;
      expect(r).toMatchObject({ total: 100000, subtotal: 100000, fulfillment: 'delivery' });
      expect(r.shippingFee).toBeUndefined();
    });

    it('shop có phí: đặt được đúng số khách thấy, phí để chưa tính cho shop báo', async () => {
      const s = await openShop();
      await setShipping(s, { fee: 15000, freeFrom: 200000, pickup: true }).expect(200);
      await place(s, 100000).expect(201);
      const [o] = await orders(s);
      expect(o).toMatchObject({ fulfillment: 'delivery', subtotal: 100000, total: 100000 });
      expect(o.shippingFee).toBeUndefined();
      // Đơn đủ mốc thì phí đúng là 0, không cần báo lại.
      expect((await place(s, 200000, { items: items(s, 2) }).expect(201)).body.shippingFee).toBe(0);
      expect((await place(s, 115000).expect(409)).body.code).toBe('PRICE_CHANGED');
      await place(s, 100000, { customer: LAN }).expect(400);
    });
  });

  it('chuyển khoản: QR và đối soát theo tổng đã gồm phí giao', async () => {
    const s = await openShop();
    const acc = await http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: '0001112223', accountName: 'LAN', password: s.password }).expect(200);
    await setShipping(s, { fee: 15000 }).expect(200);
    const ref = randomUUID();
    const r = (await place(s, 115000, { clientRef: ref, fulfillment: 'delivery', paymentMethod: 'bank' }).expect(201)).body;
    expect(r.transfer.amount).toBe(115000);
    let n = 0;
    const pay = (transferAmount: number) =>
      http.post('/v1/public/webhooks/sepay').query({ merchantId: s.merchantId }).set('authorization', `Apikey ${acc.body.webhookKey}`)
        .send({ id: ++n, transactionDate: '2026-12-22 10:00:00', accountNumber: '0001112223', content: r.transfer.content, transferType: 'in', transferAmount }).expect(200);
    const receipt = async () => (await http.get(`/v1/public/orders/${ref}`).query({ merchantId: s.merchantId }).expect(200)).body;
    await pay(100000);
    expect(await receipt()).toMatchObject({ paymentStatus: 'partial', paidAmount: 100000, transfer: { amount: 15000 } });
    await pay(15000);
    expect(await receipt()).toMatchObject({ paymentStatus: 'paid', paidAmount: 115000 });
  });

  it('DB chặn đơn cộng sai, giao mà thiếu địa chỉ, tới lấy mà có phí; saas_app không sửa được cột tiền', async () => {
    const s = await openShop();
    const insert = (cols: string, vals: string) =>
      adminSql(`INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, ${cols}) VALUES (gen_random_uuid(), $1, 'DH-' || left(gen_random_uuid()::text, 6), gen_random_uuid(), 'K', '0912345678', ${vals})`, [s.merchantId]);
    await insert('customer_address, subtotal, shipping_fee, total', "'12 Lê Lợi', 100, 15, 115");
    // Bản API cũ không biết các cột mới: vẫn ghi được, tiền hàng tự lấy theo tổng.
    await insert('customer_address, total', "'12 Lê Lợi', 70");
    expect((await adminSql('SELECT subtotal, shipping_fee, fulfillment FROM orders WHERE total = 70')).rows).toEqual([{ subtotal: '70', shipping_fee: null, fulfillment: 'delivery' }]);
    await expect(insert('customer_address, subtotal, shipping_fee, total', "'12 Lê Lợi', 100, 15, 100")).rejects.toThrow(/check constraint/);
    await expect(insert('customer_address, subtotal, discount, total', "'12 Lê Lợi', 100, 101, 0")).rejects.toThrow(/check constraint/);
    await expect(insert('subtotal, total', '100, 100')).rejects.toThrow(/check constraint/);
    await expect(insert('fulfillment, subtotal, shipping_fee, total', "'pickup', 100, 15, 115")).rejects.toThrow(/check constraint/);
    const c = await appRoleClient();
    try {
      for (const col of ['subtotal', 'discount', 'shipping_fee', 'fulfillment', 'pickup_branch']) await expect(c.query(`UPDATE orders SET ${col} = NULL`)).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });

  it('migration 037 giữ nguyên số của đơn có từ trước', async () => {
    const dir = join(__dirname, '../src/db/migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    const at = files.findIndex((f) => f.startsWith('037_'));
    expect(at).toBeGreaterThan(0);
    const run = async (url: string, fn: (c: Client) => Promise<unknown>) => {
      const c = new Client({ connectionString: url });
      await c.connect();
      try {
        await fn(c);
      } finally {
        await c.end();
      }
    };
    const name = `saas_shipping_backfill_${process.pid}_test`;
    const url = new URL(TEST_DB_ADMIN_URL);
    url.pathname = `/${name}`;
    await run(TEST_DB_ADMIN_URL, (c) => c.query(`CREATE DATABASE ${name}`));
    try {
      await run(url.toString(), async (c) => {
        const sql = (f: string) => readFileSync(join(dir, f), 'utf8');
        for (const f of files.slice(0, at)) await c.query(sql(f));
        const m = randomUUID();
        await c.query("INSERT INTO merchants (id, name) VALUES ($1, 'A')", [m]);
        await c.query(
          `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, total, payment_method, paid_amount)
           VALUES (gen_random_uuid(), $1, 'DH-CU', gen_random_uuid(), 'K', '0912345678', '12 Lê Lợi', 250000, 'bank', 100000)`,
          [m],
        );
        await c.query(sql(files[at]!));
        expect((await c.query('SELECT total, subtotal, discount, shipping_fee, fulfillment, pickup_branch, paid_amount, customer_address FROM orders')).rows).toEqual([
          { total: '250000', subtotal: '250000', discount: '0', shipping_fee: null, fulfillment: 'delivery', pickup_branch: null, paid_amount: '100000', customer_address: '12 Lê Lợi' },
        ]);
      });
    } finally {
      await run(TEST_DB_ADMIN_URL, (c) => c.query(`DROP DATABASE ${name}`));
    }
  }, 30_000);
});
