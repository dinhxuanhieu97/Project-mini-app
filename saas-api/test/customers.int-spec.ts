import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { CustomerDetail, CustomerOverview, CustomerPage } from '@saas/schema';
import { vnDate } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, addMember, appRoleClient, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

/** S192: khách hàng tự có từ đơn và lịch hẹn. */
describe('Khách hàng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const DAY = 86_400_000;
  const LAN = { name: 'Trần Lan', phone: '0901234567' };

  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  async function admin<T>(fn: (c: Client) => Promise<T>, url = TEST_DB_ADMIN_URL): Promise<T> {
    const c = new Client({ connectionString: url });
    await c.connect();
    try {
      return await fn(c);
    } finally {
      await c.end();
    }
  }

  async function openShop(name = 'Luna Spa') {
    const s = await registerShop(http, name);
    await publishDraft(http, s.appId, s.h);
    const add = async (kind: string, title: string, data: object) => (await http.post(`/v1/manage/content/${kind}`).set(s.h).send({ title, data }).expect(201)).body.id as string;
    const productId = await add('product', 'Serum', { price: 100000 });
    const serviceId = await add('service', 'Gội dưỡng sinh', { price: 200000, durationMin: 30 });
    await http
      .put('/v1/manage/bookings/settings')
      .set(s.h)
      .send({ enabled: true, openDays: [0, 1, 2, 3, 4, 5, 6], openTime: '08:00', closeTime: '20:00', stepMinutes: 30, leadMinutes: 0, maxDaysAhead: 14, capacity: 5, reminderMinutes: 0, staff: [] })
      .expect(200);
    return { ...s, productId, serviceId };
  }
  type Open = Awaited<ReturnType<typeof openShop>>;

  const order = (s: Open, customer: { name: string; phone: string } = LAN, clientRef = randomUUID()) =>
    http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef, items: [{ productId: s.productId, quantity: 1 }], customer: { ...customer, address: '12 Lê Lợi, Quận 1' }, expectedTotal: 100000 });
  const inDays = (n: number) => vnDate(new Date(Date.now() + n * DAY));
  const book = (s: Open, customer: { name: string; phone: string } = LAN, time = '10:00') =>
    http.post('/v1/public/bookings').query({ merchantId: s.merchantId }).send({ clientRef: randomUUID(), serviceId: s.serviceId, date: inDays(3), time, customer });
  const shopBook = (s: Open, customer: { name: string; phone?: string }) =>
    http.post('/v1/manage/bookings').set(s.h).send({ clientRef: randomUUID(), serviceId: s.serviceId, date: inDays(2), time: '09:00', customer });
  const list = async (s: Shop, query: object = {}): Promise<CustomerPage> => (await http.get('/v1/manage/customers').set(s.h).query(query).expect(200)).body;
  const detail = async (s: Shop, id: string): Promise<CustomerDetail> => (await http.get(`/v1/manage/customers/${id}`).set(s.h).expect(200)).body;
  const finishOrders = async (s: Shop) => {
    for (const o of (await http.get('/v1/manage/orders').set(s.h).query({ status: 'new' })).body.items) {
      for (const status of ['confirmed', 'done']) await http.put(`/v1/manage/orders/${o.id}/status`).set(s.h).send({ status }).expect(200);
    }
  };
  const age = (days: number) =>
    admin(async (c) => {
      await c.query('UPDATE orders SET created_at = created_at - make_interval(days => $1)', [days]);
      await c.query('UPDATE customers SET created_at = created_at - make_interval(days => $1)', [days]);
    });

  describe('tự tạo từ đơn và lịch', () => {
    it('đặt đơn, đặt lịch, shop thêm lịch cùng một số thì là một khách; tên chỉ cửa hàng đổi được', async () => {
      const s = await openShop();
      await order(s).expect(201);
      await book(s, { name: 'Lan Trần', phone: '+84 901 234 567' }).expect(201);
      await order(s, { ...LAN, name: 'Người lạ đổi tên' }).expect(201);
      expect((await list(s)).items[0]!.name).toBe('Trần Lan');
      await shopBook(s, { name: 'Chị Lan', phone: '0901.234.567' }).expect(201);
      const page = await list(s);
      expect(page.items).toHaveLength(1);
      expect(page.items[0]).toMatchObject({ name: 'Chị Lan', phone: '0901234567', orderCount: 0, bookingCount: 0, spent: 0, tags: [] });
      const d = await detail(s, page.items[0]!.id);
      expect([d.orderTotal, d.bookingTotal, d.orders.length, d.bookings.length]).toEqual([2, 2, 2, 2]);
      // Mỗi đơn giữ tên người đặt lúc đó.
      expect(d.orders.map((o) => o.customer.name).sort()).toEqual(['Người lạ đổi tên', 'Trần Lan']);
    });

    it('nhiều đơn và lịch gửi cùng lúc với một số chỉ ra một khách', async () => {
      const s = await openShop();
      const results = await Promise.all([order(s), order(s), order(s), book(s), book(s, LAN, '10:30')]);
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
      const page = await list(s);
      expect(page.items).toHaveLength(1);
      expect(await detail(s, page.items[0]!.id)).toMatchObject({ orderTotal: 3, bookingTotal: 2 });
    });

    it('lịch shop thêm không có số điện thoại thì không tạo khách; đơn bị từ chối cũng không để lại khách', async () => {
      const s = await openShop();
      await shopBook(s, { name: 'Khách lẻ' }).expect(201);
      await http
        .post('/v1/public/orders')
        .query({ merchantId: s.merchantId })
        .send({ clientRef: randomUUID(), items: [{ productId: s.productId, quantity: 1 }], customer: { ...LAN, address: '12 Lê Lợi' }, expectedTotal: 1 })
        .expect(409);
      expect((await list(s)).items).toEqual([]);
    });

    it('gửi lại cùng mã thiết bị không đổi tên khách', async () => {
      const s = await openShop();
      const ref = randomUUID();
      await order(s, LAN, ref).expect(201);
      await order(s, { ...LAN, name: 'Tên khác' }, ref).expect(201);
      expect((await list(s)).items[0]!.name).toBe('Trần Lan');
    });
  });

  describe('danh sách', () => {
    it('đếm đơn, lịch đã hoàn thành và tổng đã mua; đơn hủy không tính', async () => {
      const s = await openShop();
      await order(s).expect(201);
      await order(s).expect(201);
      await finishOrders(s);
      await order(s).expect(201);
      const waiting = (await http.get('/v1/manage/orders').set(s.h).query({ status: 'new' })).body.items[0];
      await http.put(`/v1/manage/orders/${waiting.id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
      await shopBook(s, LAN).expect(201);
      await admin((c) => c.query("UPDATE bookings SET status = 'done', starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour'"));
      expect((await list(s)).items[0]).toMatchObject({ orderCount: 2, bookingCount: 1, spent: 400000 });
    });

    it('tổng đã mua không gồm phí giao: danh sách, chi tiết, file CSV, doanh thu và khách nên gọi lại ra cùng một số', async () => {
      const s = await openShop();
      await http.put('/v1/manage/shipping').set(s.h).send({ delivery: true, pickup: true, fee: 15000, freeFrom: null }).expect(200);
      const place = (body: object, expectedTotal: number) =>
        http
          .post('/v1/public/orders')
          .query({ merchantId: s.merchantId })
          .send({ clientRef: randomUUID(), items: [{ productId: s.productId, quantity: 1 }], expectedTotal, ...body })
          .expect(201);
      await place({ fulfillment: 'delivery', customer: { ...LAN, address: '12 Lê Lợi, Quận 1' } }, 115000);
      await place({ fulfillment: 'pickup', customer: LAN }, 100000);
      await finishOrders(s);
      // Đơn có giảm giá (S195 chưa có đường đặt): 100.000 - 20.000 + phí 15.000.
      await admin((c) =>
        c.query(
          `WITH src AS (SELECT * FROM orders WHERE fulfillment = 'delivery'), added AS (
             INSERT INTO orders (id, merchant_id, code, client_ref, status, customer_name, customer_phone, customer_address, subtotal, discount, shipping_fee, total, payment_method, customer_id)
             SELECT gen_random_uuid(), merchant_id, 'DH-GIAM22', gen_random_uuid(), 'done', customer_name, customer_phone, customer_address, 100000, 20000, 15000, 95000, 'cod', customer_id FROM src
             RETURNING id
           )
           INSERT INTO order_items (order_id, merchant_id, position, product_id, name, price, quantity)
           SELECT added.id, i.merchant_id, i.position, i.product_id, i.name, i.price, i.quantity FROM added, src JOIN order_items i ON i.order_id = src.id`,
        ),
      );

      const [item] = (await list(s)).items;
      expect(item).toMatchObject({ orderCount: 3, spent: 280000 });
      const one = await detail(s, item!.id);
      expect(one.spent).toBe(280000);
      expect(one.orders.map((o) => o.total).sort((x, y) => x - y)).toEqual([95000, 100000, 115000]);
      const csv = (await http.get('/v1/manage/customers/export').set(s.h).expect(200)).text;
      expect(csv).toContain('280000');
      expect(csv).not.toContain('310000');
      const overview = async (): Promise<CustomerOverview> => (await http.get('/v1/manage/customers/overview').set(s.h).expect(200)).body;
      const now = await overview();
      expect(now.last30).toBe(280000);
      expect(now.months.at(-1)).toMatchObject({ fromNew: 280000, fromReturning: 0 });
      await age(70);
      expect((await overview()).callBack.map((c) => c.spent)).toEqual([280000]);
    });

    it('chỉ có đơn đã hủy thì không có lần gần nhất và không tính là lâu chưa quay lại', async () => {
      const s = await openShop();
      await order(s).expect(201);
      await admin((c) => c.query("UPDATE orders SET status = 'cancelled'"));
      await age(90);
      const page = await list(s);
      expect(page.items[0]!.lastAt).toBeNull();
      expect(page.counts).toEqual({ all: 1, new: 0, regular: 0, lapsed: 0 });
    });

    it('tab Mới, Quen, Lâu chưa quay lại và số đếm; có lịch sắp tới thì không phải lâu chưa quay lại', async () => {
      const s = await openShop();
      await order(s, { name: 'Bình', phone: '0911111111' }).expect(201);
      await order(s, { name: 'Cúc', phone: '0922222222' }).expect(201);
      await age(61);
      await shopBook(s, { name: 'Cúc', phone: '0922222222' }).expect(201);
      await admin((c) => c.query("UPDATE bookings SET created_at = created_at - interval '61 days'"));
      await order(s).expect(201);
      await order(s).expect(201);
      await finishOrders(s);
      const names = async (tab: string) => (await list(s, { tab })).items.map((c) => c.name).sort();
      expect((await list(s)).counts).toEqual({ all: 3, new: 1, regular: 1, lapsed: 1 });
      expect(await names('new')).toEqual(['Trần Lan']);
      expect(await names('regular')).toEqual(['Trần Lan']);
      expect(await names('lapsed')).toEqual(['Bình']);
    });

    it('tìm theo tên không dấu, một phần số điện thoại (kể cả +84) và nhãn; ký tự % không khớp bừa', async () => {
      const s = await openShop();
      await order(s).expect(201);
      await order(s, { name: 'Đỗ Bình', phone: '0987654321' }).expect(201);
      const lan = (await list(s, { q: 'tran lan' })).items[0]!;
      await http.put(`/v1/manage/customers/${lan.id}`).set(s.h).send({ tags: ['Khách quen'] }).expect(200);
      const names = async (q: string) => (await list(s, { q })).items.map((c) => c.name);
      expect(await names('do binh')).toEqual(['Đỗ Bình']);
      expect(await names('901 234')).toEqual(['Trần Lan']);
      expect(await names('+84901')).toEqual(['Trần Lan']);
      expect(await names('khach quen')).toEqual(['Trần Lan']);
      expect(await names('%')).toEqual([]);
      expect((await list(s, { q: 'lan' })).counts.all).toBe(1);
    });

    it('xếp theo lần gần nhất, xem tiếp không sót không lặp', async () => {
      const s = await openShop();
      await admin(async (c) => {
        for (let i = 0; i < 120; i++) {
          const id = randomUUID();
          await c.query('INSERT INTO customers (id, merchant_id, phone, name) VALUES ($1, $2, $3, $4)', [id, s.merchantId, `09${String(i).padStart(8, '0')}`, `Khách ${i}`]);
          // Cứ ba khách trùng một thời điểm; mười khách cuối không có đơn nào.
          if (i < 110)
            await c.query(
              `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, total, customer_id, created_at)
               VALUES ($1, $2, $3, $4, 'K', $5, '12 Lê Lợi', 1000, $6, now() - make_interval(mins => $7))`,
              [randomUUID(), s.merchantId, `DH-T${i}`, randomUUID(), `09${String(i).padStart(8, '0')}`, id, Math.floor(i / 3)],
            );
        }
      });
      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const p = await list(s, { page, size: 50 });
        expect(p).toMatchObject({ page, size: 50 });
        seen.push(...p.items.map((c) => `${c.lastAt ?? ''}|${c.id}`));
      }
      expect(await list(s)).toMatchObject({ page: 1, size: 20, items: { length: 20 } });
      // Số trang vượt quá (khách vừa bớt đi, địa chỉ cũ): về trang cuối thay vì trang trống.
      const beyond = await list(s, { page: 99, size: 50 });
      expect([beyond.page, beyond.items.length]).toEqual([3, 20]);
      expect(await list(s, { page: 5, q: 'không có ai' })).toMatchObject({ page: 1, items: [] });
      expect(new Set(seen).size).toBe(120);
      const times = seen.map((x) => x.split('|')[0]!);
      expect(times).toEqual([...times].sort().reverse());
    });

    it('sắp theo tổng đã mua, số lần, lần gần nhất cả hai chiều; xem tiếp không sót không lặp', async () => {
      const s = await openShop();
      await admin((c) =>
        c.query(
          `WITH k AS (
             INSERT INTO customers (id, merchant_id, phone, name) SELECT gen_random_uuid(), $1, '09' || lpad(g::text, 8, '0'), 'Khách ' || g FROM generate_series(1, 60) g RETURNING id, phone, name
           )
           INSERT INTO orders (id, merchant_id, code, client_ref, status, customer_name, customer_phone, customer_address, total, created_at, customer_id)
           SELECT gen_random_uuid(), $1, k.phone || n, gen_random_uuid(), 'done', k.name, k.phone, '12 Lê Lợi', 1000 * (right(k.phone, 2)::int % 7), now() - make_interval(days => right(k.phone, 2)::int), k.id
           FROM k, generate_series(1, 1 + right(k.phone, 2)::int % 3) n`,
          [s.merchantId],
        ),
      );
      const value = { spent: (c: CustomerPage['items'][number]) => c.spent, visits: (c: CustomerPage['items'][number]) => c.orderCount + c.bookingCount, recent: (c: CustomerPage['items'][number]) => Date.parse(c.lastAt!) };
      for (const sort of ['spent', 'visits', 'recent'] as const) {
        for (const dir of ['desc', 'asc'] as const) {
          const one = await list(s, { sort, dir, size: 50 });
          const two = await list(s, { sort, dir, size: 50, page: 2 });
          const all = [...one.items, ...two.items];
          expect(new Set(all.map((c) => c.id)).size).toBe(60);
          const values = all.map(value[sort]);
          expect(values).toEqual([...values].sort((a, b) => (dir === 'desc' ? b - a : a - b)));
        }
      }
      await http.get('/v1/manage/customers').set(s.h).query({ sort: 'name; DROP' }).expect(400);
    });

    it('tổng quan: tiền theo tháng tách khách mới và khách quay lại, 30 ngày so với 30 ngày trước, khách nên gọi lại', async () => {
      const [a, b] = [await openShop('A'), await openShop('B')];
      const add = (s: Shop, phone: string, days: number, total: number, status = 'done') =>
        admin(async (c) => {
          await c.query(`INSERT INTO customers (id, merchant_id, phone, name, created_at) VALUES ($1, $2, $3, $3, now() - make_interval(days => $4)) ON CONFLICT DO NOTHING`, [randomUUID(), s.merchantId, phone, days]);
          await c.query(
            `INSERT INTO orders (id, merchant_id, code, client_ref, status, customer_name, customer_phone, customer_address, total, created_at, customer_id)
             SELECT $1, $2, $3, $4, $5, name, phone, '12 Lê Lợi', $6, now() - make_interval(days => $7), id FROM customers WHERE merchant_id = $2 AND phone = $8`,
            [randomUUID(), s.merchantId, randomUUID().slice(0, 8), randomUUID(), status, total, days, phone],
          );
        });
      await add(a, '0900000001', 100, 500); // lâu chưa quay lại
      await add(a, '0900000002', 95, 900); // lâu chưa quay lại, mua nhiều hơn
      await add(a, '0900000003', 45, 300);
      await add(a, '0900000003', 0, 700); // quay lại
      await add(a, '0900000004', 0, 200); // mới
      await add(a, '0900000004', 0, 9999, 'cancelled');
      await add(b, '0900000001', 100, 77777);
      const o: CustomerOverview = (await http.get('/v1/manage/customers/overview').set(a.h).expect(200)).body;
      expect(o.months).toHaveLength(6);
      expect(o.months.at(-1)).toEqual({ month: vnDate(new Date()).slice(0, 7), fromNew: 200, fromReturning: 700 });
      expect([o.last30, o.previous30]).toEqual([900, 300]);
      expect(o.months.reduce((n, m) => n + m.fromNew + m.fromReturning, 0)).toBe(2600);
      expect(o.callBack.map((c) => [c.phone, c.spent])).toEqual([['0900000002', 900], ['0900000001', 500]]);
      const empty: CustomerOverview = (await http.get('/v1/manage/customers/overview').set((await openShop('C')).h).expect(200)).body;
      expect([empty.last30, empty.callBack, empty.months.length]).toEqual([0, [], 6]);
    });

    it('từ chối bộ lọc, số trang và mã khách sai', async () => {
      const s = await openShop();
      for (const q of [{ tab: 'vip' }, { page: 0 }, { page: 'x' }, { page: 1.5 }, { size: 1000 }, { q: 'a'.repeat(81) }]) await http.get('/v1/manage/customers').set(s.h).query(q).expect(400);
      await http.get('/v1/manage/customers/khong-phai-uuid').set(s.h).expect(400);
      await http.get(`/v1/manage/customers/${randomUUID()}`).set(s.h).expect(404);
    });
  });

  describe('ghi chú và nhãn', () => {
    it('mọi vai trò sửa được; chỉ đổi trường được gửi; ghi chú rỗng là xóa', async () => {
      const s = await openShop();
      await order(s).expect(201);
      const id = (await list(s)).items[0]!.id;
      const staff = await registerShop(http, 'Shop của nhân viên');
      await addMember(s.merchantId, staff.userId, 'STAFF');
      const h = { ...staff.h, 'x-merchant-id': s.merchantId };
      const put = (body: object) => http.put(`/v1/manage/customers/${id}`).set(h).send(body);
      expect((await put({ note: 'Dị ứng tinh dầu' }).expect(200)).body).toMatchObject({ note: 'Dị ứng tinh dầu', tags: [] });
      expect((await put({ tags: ['Khách quen', 'khách quen'] }).expect(200)).body).toMatchObject({ note: 'Dị ứng tinh dầu', tags: ['Khách quen'] });
      expect((await put({ note: '' }).expect(200)).body).toMatchObject({ note: '', tags: ['Khách quen'] });
      expect((await put({ note: 'a'.repeat(1001) }).expect(400)).body.issues[0].path).toEqual(['note']);
      await put({ name: 'Đổi tên' }).expect(400);
      await http.put(`/v1/manage/customers/${randomUUID()}`).set(h).send({ note: 'x' }).expect(404);
    });
  });

  describe('xuất file', () => {
    const get = (h: Record<string, string>, query: object = {}) => http.get('/v1/manage/customers/export').set(h).query(query);

    it('có BOM, giữ số 0 đầu, chặn công thức và theo mục đang lọc', async () => {
      const s = await openShop();
      await order(s, { name: '=HYPERLINK("http://x")', phone: '0901234567' }).expect(201);
      await finishOrders(s);
      const id = (await list(s)).items[0]!.id;
      await http.put(`/v1/manage/customers/${id}`).set(s.h).send({ note: 'Dòng 1\nDòng; 2', tags: ['A', 'B'] }).expect(200);
      const r = await get(s.h).expect(200);
      expect(r.headers['content-type']).toContain('text/csv');
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.text.charCodeAt(0)).toBe(0xfeff);
      expect(r.text).toContain(`"'=HYPERLINK(""http://x"")";0901 234 567;A, B;1;0;100000;`);
      expect(r.text).toContain('"Dòng 1\nDòng; 2"');
      expect((await get(s.h, { tab: 'lapsed' }).expect(200)).text.trim().split('\r\n')).toHaveLength(1);
    });

    it('nhân viên không xuất được, quản lý thì được', async () => {
      const s = await openShop();
      const other = await registerShop(http, 'Khác');
      const h = { ...other.h, 'x-merchant-id': s.merchantId };
      await addMember(s.merchantId, other.userId, 'STAFF');
      expect((await get(h).expect(403)).body.code).toBe('FORBIDDEN');
      await admin((c) => c.query("UPDATE merchant_members SET role = 'ADMIN' WHERE merchant_id = $1 AND user_id = $2", [s.merchantId, other.userId]));
      await get(h).expect(200);
    });
  });

  describe('tách cửa hàng', () => {
    it('trùng số điện thoại vẫn là hai khách riêng; shop này không xem, sửa, xuất được khách shop kia', async () => {
      const a = await openShop('Shop A');
      const b = await openShop('Shop B');
      await order(a).expect(201);
      await order(b, { name: 'Lan ở shop B', phone: LAN.phone }).expect(201);
      const [ca, cb] = [(await list(a)).items, (await list(b)).items];
      expect([ca.length, cb.length]).toEqual([1, 1]);
      expect(ca[0]!.id).not.toBe(cb[0]!.id);
      expect(ca[0]!.name).toBe('Trần Lan');
      await http.get(`/v1/manage/customers/${ca[0]!.id}`).set(b.h).expect(404);
      await http.put(`/v1/manage/customers/${ca[0]!.id}`).set(b.h).send({ note: 'x' }).expect(404);
      expect((await http.get('/v1/manage/customers/export').set(b.h).expect(200)).text).not.toContain('Trần Lan');
      await http.get('/v1/manage/customers').set({ ...b.h, 'x-merchant-id': a.merchantId }).expect(403);
      await http.get('/v1/manage/customers').expect(401);
    });

    it('tầng DB: thiếu ngữ cảnh thì không thấy khách; đơn không trỏ được sang khách shop khác; không đổi SĐT, không xóa được khách', async () => {
      const a = await openShop('Shop A');
      const b = await openShop('Shop B');
      await order(a).expect(201);
      await order(b).expect(201);
      const idA = (await list(a)).items[0]!.id;
      const c = await appRoleClient();
      try {
        expect((await c.query('SELECT 1 FROM customers')).rowCount).toBe(0);
        await c.query("SELECT set_config('app.merchant_id', $1, false)", [b.merchantId]);
        expect((await c.query('SELECT 1 FROM customers WHERE id = $1', [idA])).rowCount).toBe(0);
        await expect(c.query('INSERT INTO customers (id, merchant_id, phone, name) VALUES ($1, $2, $3, $4)', [randomUUID(), a.merchantId, '0933333333', 'X'])).rejects.toThrow(/row-level security/);
        await expect(
          c.query(
            `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, total, customer_id) VALUES ($1, $2, 'DH-X', $3, 'X', '0933333333', '12 Lê Lợi', 1, $4)`,
            [randomUUID(), b.merchantId, randomUUID(), idA],
          ),
        ).rejects.toThrow(/foreign key/);
        await expect(c.query("UPDATE customers SET phone = '0944444444'")).rejects.toThrow(/permission denied/);
        await expect(c.query('DELETE FROM customers')).rejects.toThrow(/permission denied/);
      } finally {
        await c.end();
      }
    });
  });

  it('migration 036 điền lại khách từ đơn và lịch có từ trước', async () => {
    const dir = join(__dirname, '../src/db/migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    const sql = (f: string) => readFileSync(join(dir, f), 'utf8');
    const at = files.findIndex((f) => f.startsWith('036_'));
    expect(at).toBeGreaterThan(0);
    const name = `saas_customers_backfill_${process.pid}_test`;
    const url = new URL(TEST_DB_ADMIN_URL);
    url.pathname = `/${name}`;
    await admin((c) => c.query(`CREATE DATABASE ${name}`));
    try {
      await admin(async (c) => {
        for (const f of files.slice(0, at)) await c.query(sql(f));
        const [a, b] = [randomUUID(), randomUUID()];
        await c.query("INSERT INTO merchants (id, name) VALUES ($1, 'A'), ($2, 'B')", [a, b]);
        const o = (m: string, phone: string, who: string, days: number) =>
          c.query(
            `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, total, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, '12 Lê Lợi', 1000, now() - make_interval(days => $7))`,
            [randomUUID(), m, `DH-${randomUUID().slice(0, 6)}`, randomUUID(), who, phone, days],
          );
        const l = (m: string, phone: string | null, who: string, days: number) =>
          c.query(
            `INSERT INTO bookings (id, merchant_id, code, client_ref, source, service_id, service_name, price, duration_min, starts_at, ends_at, customer_name, customer_phone, created_at)
             VALUES ($1, $2, $3, $4, 'shop', $5, 'Gội', 1000, 30, now(), now() + interval '30 minutes', $6, $7, now() - make_interval(days => $8))`,
            [randomUUID(), m, `LH-${randomUUID().slice(0, 6)}`, randomUUID(), randomUUID(), who, phone, days],
          );
        await o(a, '0901234567', 'Tên cũ', 40);
        await l(a, '0901234567', 'Tên mới', 2);
        await l(a, null, 'Khách lẻ', 1);
        await o(b, '0901234567', 'Lan shop B', 5);
        await c.query(sql(files[at]!));
        const rows = (await c.query('SELECT merchant_id, phone, name, round(extract(epoch FROM now() - created_at) / 86400)::int AS days FROM customers ORDER BY days DESC')).rows;
        expect(rows).toEqual([
          { merchant_id: a, phone: '0901234567', name: 'Tên mới', days: 40 },
          { merchant_id: b, phone: '0901234567', name: 'Lan shop B', days: 5 },
        ]);
        const orphans = await c.query(`SELECT (SELECT count(*) FROM orders WHERE customer_id IS NULL)::int AS orders, (SELECT count(*) FROM bookings WHERE customer_id IS NULL)::int AS bookings`);
        expect(orphans.rows[0]).toEqual({ orders: 0, bookings: 1 });
      }, url.toString());
    } finally {
      await admin((c) => c.query(`DROP DATABASE ${name}`));
    }
  }, 30_000); // dựng một DB mới và chạy mọi migration nên lâu hơn hạn 5 giây mặc định
});
