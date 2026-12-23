import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PublicContent, PublicProduct } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, addMember, adminSql, appRoleClient, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

const CUSTOMER = { name: 'Trần Lan', phone: '0901234567', address: '12 Lê Lợi, Quận 1' };
const PRICE = 100000;
type Level = { variantId: string | null; quantity: number };

describe('Tồn kho (S194)', () => {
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
  const track = (...levels: (Level & { seen?: number | null })[]) => ({ track: true, levels: levels.map((l) => ({ seen: null, ...l })) });
  const addProduct = async (s: Shop, stock?: object, data: object = {}, title = 'Serum'): Promise<string> =>
    (await http.post('/v1/manage/content/product').set(s.h).send({ title, data: { price: PRICE, ...data }, ...(stock ? { stock } : {}) }).expect(201)).body.id;
  const tracked = (s: Shop, quantity: number, title?: string) => addProduct(s, track({ variantId: null, quantity }), {}, title);
  const products = async (s: Shop) => (await http.get('/v1/manage/content/product').set(s.h).expect(200)).body as any[];
  const stockOf = async (s: Shop, id: string): Promise<Level[] | null> => (await products(s)).find((p) => p.id === id).stock;
  const left = async (s: Shop, id: string) => (await stockOf(s, id))![0]!.quantity;
  const setStock = (s: Shop, id: string, body: object) => http.put(`/v1/manage/products/${id}/stock`).set(s.h).send(body);
  const quote = (s: Shop, items: object[]) => http.post('/v1/public/orders/quote').query({ merchantId: s.merchantId }).send({ items });
  const place = (s: Shop, items: { productId: string; variantId?: string; quantity: number }[], extra: object = {}) =>
    http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: randomUUID(), items, customer: CUSTOMER, expectedTotal: items.reduce((n, i) => n + i.quantity * PRICE, 0), ...extra });
  const lastOrder = async (s: Shop) => (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items[0].id as string;
  const setStatus = (s: Shop, id: string, status: string) => http.put(`/v1/manage/orders/${id}/status`).set(s.h).send({ status });
  const publicContent = async (s: Shop) => (await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body;
  const M = randomUUID();
  const L = randomUUID();
  const variants = [
    { id: M, name: 'Size M', price: PRICE },
    { id: L, name: 'Size L', price: PRICE },
  ];

  describe('đặt đơn', () => {
    it('trừ đúng số đã đặt; đủ hàng tới món cuối; hết thì từ chối và không ghi đơn', async () => {
      const s = await openShop();
      const id = await tracked(s, 3);
      await place(s, [{ productId: id, quantity: 2 }]).expect(201);
      expect(await left(s, id)).toBe(1);
      const r = await place(s, [{ productId: id, quantity: 2 }]).expect(409);
      expect(r.body).toMatchObject({ code: 'OUT_OF_STOCK', issues: [{ path: ['items', 0], message: 'Chỉ còn 1' }] });
      expect(r.body.message).toContain('Serum');
      expect(await left(s, id)).toBe(1);
      await place(s, [{ productId: id, quantity: 1 }]).expect(201);
      expect((await place(s, [{ productId: id, quantity: 1 }]).expect(409)).body.issues[0].message).toBe('Hết hàng');
      expect((await adminSql('SELECT count(*)::int AS n FROM orders')).rows[0].n).toBe(2);
    });

    it('hai khách cùng đặt món cuối: đúng một đơn thành công', async () => {
      const s = await openShop();
      const id = await tracked(s, 1);
      // Giữ dòng tồn cho tới khi cả hai đơn cùng đang chờ, để chắc chắn hai đơn chạy chồng nhau thật.
      const gate = new Client({ connectionString: TEST_DB_ADMIN_URL });
      await gate.connect();
      try {
        await gate.query('BEGIN');
        await gate.query('SELECT 1 FROM stock_levels FOR UPDATE');
        const both = Promise.all(['0901234561', '0901234562'].map((phone) => place(s, [{ productId: id, quantity: 1 }], { customer: { ...CUSTOMER, phone } }).then((r) => r)));
        const waiting = async () =>
          (await adminSql("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")).rows[0].n as number;
        for (let n = 0; n < 100 && (await waiting()) < 2; n++) await new Promise((r) => setTimeout(r, 20));
        expect(await waiting()).toBe(2);
        await gate.query('COMMIT');
        const rs = await both;
        expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
        expect(rs.find((r) => r.status === 409)!.body.code).toBe('OUT_OF_STOCK');
      } finally {
        await gate.end();
      }
      expect(await left(s, id)).toBe(0);
      expect((await adminSql('SELECT count(*)::int AS n FROM orders')).rows[0].n).toBe(1);
    });

    it('giỏ hai món xếp ngược nhau đặt song song không khóa chéo', async () => {
      const s = await openShop();
      const a = await tracked(s, 50, 'A');
      const b = await tracked(s, 50, 'B');
      const rs = await Promise.all(
        Array.from({ length: 16 }, (_, n) =>
          place(s, (n % 2 ? [a, b] : [b, a]).map((productId) => ({ productId, quantity: 1 })), { customer: { ...CUSTOMER, phone: `09012345${10 + n}` } }),
        ),
      );
      expect(rs.map((r) => r.status)).toEqual(Array(16).fill(201));
      expect([await left(s, a), await left(s, b)]).toEqual([34, 34]);
    });

    it('một món thiếu thì cả đơn không trừ gì; chỉ đúng món thiếu', async () => {
      const s = await openShop();
      const a = await tracked(s, 5, 'Kem');
      const b = await tracked(s, 1, 'Son');
      const r = await place(s, [{ productId: a, quantity: 2 }, { productId: b, quantity: 2 }]).expect(409);
      expect(r.body.issues).toEqual([{ path: ['items', 1], message: 'Chỉ còn 1' }]);
      expect([await left(s, a), await left(s, b)]).toEqual([5, 1]);
    });

    it('gửi lại cùng clientRef không trừ lần hai, kể cả khi đã hết', async () => {
      const s = await openShop();
      const id = await tracked(s, 1);
      const clientRef = randomUUID();
      const first = await place(s, [{ productId: id, quantity: 1 }], { clientRef }).expect(201);
      const again = await place(s, [{ productId: id, quantity: 1 }], { clientRef }).expect(201);
      expect(again.body.code).toBe(first.body.code);
      expect(await left(s, id)).toBe(0);
    });

    it('xem trước và đặt đơn báo hết hàng giống hệt nhau; xem trước không trừ', async () => {
      const s = await openShop();
      const id = await tracked(s, 2);
      await quote(s, [{ productId: id, quantity: 2 }]).expect(200);
      expect(await left(s, id)).toBe(2);
      const items = [{ productId: id, quantity: 3 }];
      const q = await quote(s, items).expect(409);
      expect(q.body.code).toBe('OUT_OF_STOCK');
      expect((await place(s, items).expect(409)).body).toEqual(q.body);
    });

    it('đơn bị từ chối vì giá đổi thì không trừ', async () => {
      const s = await openShop();
      const id = await tracked(s, 2);
      expect((await place(s, [{ productId: id, quantity: 1 }], { expectedTotal: 1 }).expect(409)).body.code).toBe('PRICE_CHANGED');
      expect(await left(s, id)).toBe(2);
    });

    it('không theo dõi thì bán như trước, không có số tồn nào', async () => {
      const s = await openShop();
      const id = await addProduct(s);
      await place(s, [{ productId: id, quantity: 99 }]).expect(201);
      expect(await stockOf(s, id)).toBeNull();
      expect((await publicContent(s)).products[0]).not.toHaveProperty('stock');
      expect((await adminSql('SELECT 1 FROM stock_levels')).rowCount).toBe(0);
    });

    it('từng biến thể có số riêng', async () => {
      const s = await openShop();
      const id = await addProduct(s, track({ variantId: M, quantity: 1 }, { variantId: L, quantity: 5 }), { variants });
      await place(s, [{ productId: id, variantId: M, quantity: 1 }, { productId: id, variantId: L, quantity: 2 }]).expect(201);
      expect(await stockOf(s, id)).toEqual([{ variantId: M, quantity: 0 }, { variantId: L, quantity: 3 }]);
      const r = await place(s, [{ productId: id, variantId: M, quantity: 1 }]).expect(409);
      expect(r.body.message).toContain('Size M');
      await place(s, [{ productId: id, variantId: L, quantity: 1 }]).expect(201);
    });
  });

  describe('hủy đơn', () => {
    it('cộng lại đúng số, một lần, từ mọi trạng thái còn hủy được; hoàn thành thì không cộng', async () => {
      const s = await openShop();
      const id = await tracked(s, 10);
      for (const steps of [[], ['confirmed'], ['confirmed', 'shipping']]) {
        await place(s, [{ productId: id, quantity: 3 }]).expect(201);
        expect(await left(s, id)).toBe(7);
        const order = await lastOrder(s);
        for (const st of steps) await setStatus(s, order, st).expect(200);
        await setStatus(s, order, 'cancelled').expect(200);
        expect(await left(s, id)).toBe(10);
        await setStatus(s, order, 'cancelled').expect(409);
        expect(await left(s, id)).toBe(10);
      }
      await place(s, [{ productId: id, quantity: 1 }]).expect(201);
      const order = await lastOrder(s);
      await setStatus(s, order, 'confirmed').expect(200);
      await setStatus(s, order, 'done').expect(200);
      expect(await left(s, id)).toBe(9);
    });

    it('bấm hủy hai lần cùng lúc chỉ cộng một lần', async () => {
      const s = await openShop();
      const id = await tracked(s, 5);
      await place(s, [{ productId: id, quantity: 2 }]).expect(201);
      const order = await lastOrder(s);
      const rs = await Promise.all([setStatus(s, order, 'cancelled'), setStatus(s, order, 'cancelled')]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await left(s, id)).toBe(5);
    });

    it('đặt mới và hủy cùng lúc vẫn ra đúng số', async () => {
      const s = await openShop();
      const a = await tracked(s, 20, 'A');
      const b = await tracked(s, 20, 'B');
      const ids: string[] = [];
      for (let n = 0; n < 5; n++) {
        await place(s, [{ productId: a, quantity: 1 }, { productId: b, quantity: 1 }]).expect(201);
        ids.push(await lastOrder(s));
      }
      const rs = await Promise.all([
        ...ids.map((o) => setStatus(s, o, 'cancelled')),
        ...Array.from({ length: 5 }, (_, n) => place(s, [{ productId: b, quantity: 1 }, { productId: a, quantity: 1 }], { customer: { ...CUSTOMER, phone: `090999888${n}` } })),
      ]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201, 201, 201, 201, 201]);
      expect([await left(s, a), await left(s, b)]).toEqual([15, 15]);
    });

    it('đơn đặt lúc chưa theo dõi, hoặc trước khi tắt rồi bật lại, thì hủy không cộng khống', async () => {
      const s = await openShop();
      const id = await addProduct(s);
      await place(s, [{ productId: id, quantity: 4 }]).expect(201);
      const before = await lastOrder(s);
      await setStock(s, id, track({ variantId: null, quantity: 10 })).expect(200);
      await setStatus(s, before, 'cancelled').expect(200);
      expect(await left(s, id)).toBe(10);

      await place(s, [{ productId: id, quantity: 2 }]).expect(201);
      const old = await lastOrder(s);
      await setStock(s, id, { track: false }).expect(200);
      expect(await stockOf(s, id)).toBeNull();
      await setStock(s, id, track({ variantId: null, quantity: 6 })).expect(200);
      await setStatus(s, old, 'cancelled').expect(200);
      expect(await left(s, id)).toBe(6);
    });

    it('sản phẩm đã xóa thì vẫn hủy được đơn', async () => {
      const s = await openShop();
      const id = await tracked(s, 2);
      await place(s, [{ productId: id, quantity: 1 }]).expect(201);
      const order = await lastOrder(s);
      await http.put(`/v1/manage/products/${id}/status`).set(s.h).send({ status: 'trash' }).expect(200);
      await http.delete(`/v1/manage/content/product/${id}`).set(s.h).expect(204);
      expect((await adminSql('SELECT 1 FROM stock_levels')).rowCount).toBe(0);
      await setStatus(s, order, 'cancelled').expect(200);
    });
  });

  describe('chủ shop sửa số lượng', () => {
    it('sửa đúng khi số đang thấy còn đúng; có đơn mới thì 409 kèm số thật, không ghi đè', async () => {
      const s = await openShop();
      const id = await tracked(s, 8);
      expect((await setStock(s, id, track({ variantId: null, quantity: 12, seen: 8 })).expect(200)).body.stock).toEqual([{ variantId: null, quantity: 12 }]);
      await place(s, [{ productId: id, quantity: 5 }]).expect(201);
      const r = await setStock(s, id, track({ variantId: null, quantity: 20, seen: 12 })).expect(409);
      expect(r.body.code).toBe('STOCK_CHANGED');
      expect(r.body.message).toContain('7');
      expect(await left(s, id)).toBe(7);
      await setStock(s, id, track({ variantId: null, quantity: 20, seen: 7 })).expect(200);
    });

    it('lưu form sản phẩm không kèm số tồn, hoặc số tồn không đổi, thì giữ số vừa trừ bởi đơn', async () => {
      const s = await openShop();
      const id = await tracked(s, 8);
      await place(s, [{ productId: id, quantity: 3 }]).expect(201);
      const put = (extra: object) => http.put(`/v1/manage/content/product/${id}`).set(s.h).send({ title: 'Serum mới', data: { price: PRICE }, ...extra });
      expect((await put({}).expect(200)).body.stock).toEqual([{ variantId: null, quantity: 5 }]);
      await put({ stock: track({ variantId: null, quantity: 8, seen: 8 }) }).expect(200);
      expect(await left(s, id)).toBe(5);
      // Số bị lệch thì không lưu phần nào của form.
      expect((await put({ title: 'Khác', stock: track({ variantId: null, quantity: 9, seen: 8 }) }).expect(409)).body.code).toBe('STOCK_CHANGED');
      expect((await products(s))[0].title).toBe('Serum mới');
      await put({ stock: { track: false } }).expect(200);
      expect(await stockOf(s, id)).toBeNull();
    });

    it('thêm, bỏ biến thể: bỏ thì mất dòng tồn, thêm thì phải nhập số; đổi về không biến thể cũng vậy', async () => {
      const s = await openShop();
      const id = await addProduct(s, track({ variantId: M, quantity: 4 }, { variantId: L, quantity: 5 }), { variants });
      const X = randomUUID();
      const put = (vs: object[], stock?: object) =>
        http.put(`/v1/manage/content/product/${id}`).set(s.h).send({ title: 'Áo', data: { price: PRICE, variants: vs }, ...(stock ? { stock } : {}) });
      const withX = [variants[0]!, { id: X, name: 'Size X', price: PRICE }];
      const miss = await put(withX, track({ variantId: M, quantity: 4, seen: 4 })).expect(400);
      expect(miss.body.issues[0].message).toContain('Size X');
      await put(withX, track({ variantId: M, quantity: 4, seen: 4 }, { variantId: X, quantity: 1 })).expect(200);
      expect(await stockOf(s, id)).toEqual([{ variantId: M, quantity: 4 }, { variantId: X, quantity: 1 }]);
      await put([], track({ variantId: null, quantity: 9 })).expect(200);
      expect(await stockOf(s, id)).toEqual([{ variantId: null, quantity: 9 }]);
      await put(variants).expect(200);
      expect(await stockOf(s, id)).toBeNull();
    });

    it('sửa nhanh một biến thể không đụng biến thể khác', async () => {
      const s = await openShop();
      const id = await addProduct(s, track({ variantId: M, quantity: 4 }, { variantId: L, quantity: 5 }), { variants });
      await place(s, [{ productId: id, variantId: L, quantity: 1 }]).expect(201);
      await setStock(s, id, track({ variantId: M, quantity: 10, seen: 4 })).expect(200);
      expect(await stockOf(s, id)).toEqual([{ variantId: M, quantity: 10 }, { variantId: L, quantity: 4 }]);
      expect((await setStock(s, id, track({ variantId: M, quantity: 1, seen: 4 })).expect(409)).body.message).toContain('Size M');
      expect((await setStock(s, id, track({ variantId: randomUUID(), quantity: 1 })).expect(409)).body.code).toBe('STOCK_CHANGED');
    });

    it('hai người bật hoặc sửa cùng lúc: một người được, người kia thấy 409', async () => {
      const s = await openShop();
      const id = await addProduct(s);
      const on = await Promise.all([3, 4].map((quantity) => setStock(s, id, track({ variantId: null, quantity }))));
      expect(on.map((r) => r.status).sort()).toEqual([200, 409]);
      const seen = await left(s, id);
      const edit = await Promise.all([30, 40].map((quantity) => setStock(s, id, track({ variantId: null, quantity, seen }))));
      expect(edit.map((r) => r.status).sort()).toEqual([200, 409]);
    });

    it('từ chối số sai, loại nội dung khác, sản phẩm không có', async () => {
      const s = await openShop();
      const id = await tracked(s, 1);
      for (const quantity of [-1, 1.5, 1_000_001, '5', null]) await setStock(s, id, { track: true, levels: [{ variantId: null, quantity, seen: 1 }] }).expect(400);
      await setStock(s, id, { track: true, levels: [] }).expect(400);
      await setStock(s, id, track({ variantId: null, quantity: 1, seen: 1 }, { variantId: null, quantity: 2, seen: 1 })).expect(400);
      await setStock(s, id, {}).expect(400);
      await setStock(s, randomUUID(), { track: false }).expect(404);
      const service = await http.post('/v1/manage/content/service').set(s.h).send({ title: 'Gội', data: { price: 1 }, stock: track({ variantId: null, quantity: 1 }) });
      expect(service.status).toBe(400);
      expect(await left(s, id)).toBe(1);
    });
  });

  describe('khách thấy gì', () => {
    it('gửi số còn tối đa 99, để lộ không quá mức cần; biến thể nằm ở trường riêng', async () => {
      const s = await openShop();
      const many = await tracked(s, 5000, 'Nhiều');
      const few = await tracked(s, 2, 'Ít');
      const v = await addProduct(s, track({ variantId: M, quantity: 0 }, { variantId: L, quantity: 3 }), { variants }, 'Áo');
      const body = await publicContent(s);
      const of = (id: string) => body.products.find((p: any) => p.id === id);
      expect(of(many).stock).toBe(99);
      expect(of(few).stock).toBe(2);
      expect(of(v).variantStock).toEqual({ [M]: 0, [L]: 3 });
      // Mini App bản cũ kiểm chặt từng biến thể: thêm trường lạ vào đó là hỏng cả gói nội dung.
      expect(of(v).variants).toEqual(variants);
      expect(PublicContent.safeParse(body).success).toBe(true);
      const one = (await http.get(`/v1/public/products/${v}`).query({ merchantId: s.merchantId }).expect(200)).body;
      expect(one).toMatchObject({ variants, variantStock: { [M]: 0, [L]: 3 } });
      expect(PublicProduct.safeParse(one).success).toBe(true);
    });
  });

  it('nhập CSV sản phẩm không làm mất tồn', async () => {
    const s = await openShop();
    const id = await tracked(s, 7);
    const { text } = await http.get('/v1/manage/products/export').set(s.h).expect(200);
    const csv = text.replace('100000', '100.000').replace('Serum', 'SERUM');
    const r = await http.post('/v1/manage/products/import').set(s.h).send({ csv, apply: true }).expect(200);
    expect(r.body).toMatchObject({ applied: true, created: 0, updated: 1 });
    expect(await left(s, id)).toBe(7);
  });

  it('chéo tenant và quyền: shop khác không đọc, không sửa, không trừ được; STAFF chỉ xem', async () => {
    const a = await openShop();
    const b = await openShop();
    const id = await tracked(a, 5);
    await setStock(b, id, track({ variantId: null, quantity: 1, seen: 5 })).expect(404);
    await setStock(b, id, { track: false }).expect(404);
    expect((await place(b, [{ productId: id, quantity: 1 }]).expect(409)).body.code).toBe('ITEM_UNAVAILABLE');
    await http.put(`/v1/manage/products/${id}/stock`).send({ track: false }).expect(401);
    await addMember(a.merchantId, b.userId, 'STAFF');
    const staff = { ...b, h: { ...b.h, 'x-merchant-id': a.merchantId } };
    expect(await left(staff, id)).toBe(5);
    await setStock(staff, id, { track: false }).expect(403);
    // Nhân viên vẫn hủy được đơn, và hủy thì số được cộng lại.
    await place(a, [{ productId: id, quantity: 2 }]).expect(201);
    await setStatus(staff, await lastOrder(a), 'cancelled').expect(200);
    expect(await left(a, id)).toBe(5);

    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT 1 FROM stock_levels')).rowCount).toBe(0);
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.merchant_id', $1, true)", [b.merchantId]);
      expect((await c.query('SELECT 1 FROM stock_levels')).rowCount).toBe(0);
      expect((await c.query('UPDATE stock_levels SET quantity = 0')).rowCount).toBe(0);
      expect((await c.query('DELETE FROM stock_levels')).rowCount).toBe(0);
      await c.query('SAVEPOINT x');
      await expect(c.query('INSERT INTO stock_levels (id, merchant_id, product_id, quantity) VALUES ($1, $2, $3, 1)', [randomUUID(), a.merchantId, id])).rejects.toThrow(/row-level security/);
      await c.query('ROLLBACK TO x');
      // Khóa ngoại kép: không gắn được tồn của shop mình vào sản phẩm của shop khác.
      await expect(c.query('INSERT INTO stock_levels (id, merchant_id, product_id, quantity) VALUES ($1, $2, $3, 1)', [randomUUID(), b.merchantId, id])).rejects.toThrow(/foreign key/);
      await c.query('ROLLBACK');
      await expect(c.query('UPDATE stock_levels SET product_id = product_id')).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
    await expect(adminSql('UPDATE stock_levels SET quantity = -1')).rejects.toThrow(/check constraint/);
  });
});
