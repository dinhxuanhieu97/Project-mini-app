import { disableFeature } from './feature-fixture';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ManageOrder, ManageVoucher, OrderQuote, OrderReceipt, PublicContent } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, addMember, adminSql, appRoleClient, createTestApp, expectPaging, publishDraft, registerShop, resetDb, waitForLocked, type Shop } from './helpers';

const LAN = { name: 'Trần Lan', phone: '0901234567', address: '12 Lê Lợi, Quận 1' };
const PRICE = 100000;
const HOUR = 3600_000;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const GUESS = 'Không dùng được mã này. Kiểm tra lại mã và điều kiện cửa hàng đã báo.';
const WRONG_LIMIT = 5;

describe('Mã giảm giá (S195)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let ip = 0;
  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100, wrongCodesPerIp: WRONG_LIMIT } });
    app.set('trust proxy', true);
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    ip++;
    await resetDb();
  });

  type Open = Shop & { productId: string };
  /** Mỗi test một IP, để lượt gõ sai của test này không chặn test sau. */
  const from = (r: request.Test, addr = `10.0.0.${ip}`) => r.set('x-forwarded-for', addr);
  async function openShop(): Promise<Open> {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    const p = await http.post('/v1/manage/content/product').set(s.h).send({ title: 'Serum', data: { price: PRICE } }).expect(201);
    return { ...s, productId: p.body.id };
  }
  const body = (over: object = {}) => ({ code: 'LAN20', type: 'percent', value: 20, startsAt: at(-1), endsAt: at(24), ...over });
  const create = (s: Shop, over: object = {}) => http.post('/v1/manage/vouchers').set(s.h).send(body(over));
  const make = async (s: Shop, over: object = {}): Promise<ManageVoucher> => (await create(s, over).expect(201)).body;
  const update = (s: Shop, id: string, over: object) => http.put(`/v1/manage/vouchers/${id}`).set(s.h).send(over);
  const stop = (s: Shop, id: string) => http.post(`/v1/manage/vouchers/${id}/stop`).set(s.h);
  const list = (s: Shop, query: object = {}) => http.get('/v1/manage/vouchers').query(query).set(s.h);
  const one = async (s: Shop, id: string): Promise<ManageVoucher> => (await list(s).expect(200)).body.items.find((v: ManageVoucher) => v.id === id);
  const inputOf = ({ id: _i, status: _s, used: _u, saved: _v, locked: _l, ...v }: ManageVoucher) => v;
  const items = (s: Open, quantity = 2) => [{ productId: s.productId, quantity }];
  const quote = (s: Open, over: object = {}, addr?: string) => from(http.post('/v1/public/orders/quote').query({ merchantId: s.merchantId }), addr).send({ items: items(s), ...over });
  const place = (s: Open, expectedTotal: number, over: object = {}) =>
    from(http.post('/v1/public/orders').query({ merchantId: s.merchantId })).send({ clientRef: randomUUID(), items: items(s), customer: LAN, fulfillment: 'delivery', expectedTotal, ...over });
  const orders = async (s: Shop): Promise<ManageOrder[]> => (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items;
  const setStatus = (s: Shop, id: string, status: string) => http.put(`/v1/manage/orders/${id}/status`).set(s.h).send({ status });
  const count = async (table: string) => (await adminSql(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n as number;

  it('tắt mã vẫn đọc, dừng mã và đặt đơn không mã', async () => {
    const s = await openShop();
    const v = await make(s);
    await disableFeature(s,'vouchers');
    for (const r of [create(s),update(s,v.id,body())])
      expect((await r.expect(403)).body.code).toBe('FEATURE_DISABLED');
    expect((await one(s,v.id)).code).toBe(v.code);
    // Khách đã lưu mã từ trước: thấy lý do, giỏ vẫn tính tiền và đặt được khi bỏ mã.
    const kept = (await quote(s,{voucherCode:v.code}).expect(200)).body, plain = (await quote(s).expect(200)).body;
    expect(kept).toMatchObject({voucherError:'Cửa hàng đang tạm ngừng áp dụng mã giảm giá.',total:plain.total});
    expect(plain.vouchers).toBeUndefined();
    expect((await place(s,160000,{voucherCode:v.code}).expect(409)).body.code).toBe('VOUCHER_INVALID');
    expect((await http.get('/v1/public/content').query({merchantId:s.merchantId}).expect(200)).body.vouchers).toEqual([]);
    await stop(s,v.id).expect(200);
    await place(s,200000).expect(201);
  });

  describe('quản lý', () => {
    it('tạo, đọc lại, lọc theo tình trạng, tìm theo mã hoặc tên', async () => {
      const s = await openShop();
      const v = await make(s, { code: ' lan 20', name: 'Tri ân khách quen', maxDiscount: 50000, minSubtotal: 199000, totalLimit: 100 });
      expect(ManageVoucher.strict().safeParse(v).success).toBe(true);
      expect(v).toMatchObject({ code: 'LAN20', name: 'Tri ân khách quen', type: 'percent', value: 20, maxDiscount: 50000, minSubtotal: 199000, totalLimit: 100, perCustomerLimit: 1, listed: true, status: 'running', used: 0, saved: 0, locked: false });
      await make(s, { code: 'TET2027', startsAt: at(5) });
      await make(s, { code: 'DAHET', startsAt: at(-5), endsAt: at(-1) });
      const stopped = await make(s, { code: 'DUNGLAI' });
      expect((await stop(s, stopped.id).expect(200)).body.status).toBe('stopped');
      const all = (await list(s).expect(200)).body;
      expect(all.counts).toEqual({ all: 4, running: 1, upcoming: 1, ended: 2 });
      expect(all.items.map((x: ManageVoucher) => x.code)).toEqual(['DUNGLAI', 'DAHET', 'TET2027', 'LAN20']);
      const codes = async (q: object) => (await list(s, q).expect(200)).body.items.map((x: ManageVoucher) => x.code);
      expect(await codes({ status: 'running' })).toEqual(['LAN20']);
      expect(await codes({ status: 'upcoming' })).toEqual(['TET2027']);
      expect(await codes({ status: 'ended' })).toEqual(['DUNGLAI', 'DAHET']);
      expect(await codes({ q: 'lan2' })).toEqual(['LAN20']);
      expect(await codes({ q: 'KHÁCH' })).toEqual(['LAN20']);
      expect(await codes({ q: '%' })).toEqual([]);
      await list(s, { status: 'la' }).expect(400);
    });

    it('chia trang như mọi danh sách', async () => {
      const s = await openShop();
      for (let n = 0; n < 21; n++) await make(s, { code: `MA${100 + n}` });
      await expectPaging((q) => list(s, q), 21);
    });

    it('mã trùng trong cửa hàng bị từ chối ở đúng ô; cửa hàng khác vẫn đặt được mã đó', async () => {
      const a = await openShop();
      const b = await openShop();
      await make(a);
      const r = await create(a, { code: 'lan20' }).expect(409);
      expect(r.body).toMatchObject({ code: 'VOUCHER_CODE_TAKEN', issues: [{ path: ['code'] }] });
      await make(b);
      const other = await make(a, { code: 'KHAC' });
      expect((await update(a, other.id, { ...inputOf(other), code: 'LAN20' }).expect(409)).body.code).toBe('VOUCHER_CODE_TAKEN');
      expect((await create(a, { code: 'x' }).expect(400)).body.issues[0].path).toEqual(['code']);
    });

    it('chưa ai dùng thì sửa được hết; có người dùng thì chỉ còn tên, giờ kết thúc, tổng số lượt', async () => {
      const s = await openShop();
      const v = await make(s);
      const edited = (await update(s, v.id, { ...inputOf(v), value: 30, code: 'LAN30' }).expect(200)).body as ManageVoucher;
      expect(edited).toMatchObject({ code: 'LAN30', value: 30 });
      await place(s, 140000, { voucherCode: 'LAN30' }).expect(201);
      const used = await one(s, v.id);
      expect(used).toMatchObject({ used: 1, saved: 60000, locked: true });
      for (const change of [{ value: 10 }, { type: 'amount' }, { code: 'KHAC' }, { minSubtotal: 1 }, { maxDiscount: 5 }, { startsAt: at(-3) }, { perCustomerLimit: 2 }, { listed: false }]) {
        expect((await update(s, v.id, { ...inputOf(used), ...change }).expect(409)).body.code).toBe('VOUCHER_IN_USE');
      }
      const endsAt = at(48);
      expect((await update(s, v.id, { ...inputOf(used), name: 'Tên mới', endsAt, totalLimit: 5 }).expect(200)).body).toMatchObject({ name: 'Tên mới', endsAt, totalLimit: 5 });
      // Đơn hủy trả lượt nhưng mã đã phát ra vẫn khóa.
      await setStatus(s, (await orders(s))[0]!.id, 'cancelled').expect(200);
      expect(await one(s, v.id)).toMatchObject({ used: 0, saved: 0, locked: true });
    });

    it('mẫu vé: mặc định mẫu đầu, đổi được cả khi đã có khách dùng, khách thấy đúng mẫu', async () => {
      const s = await openShop();
      const v = await make(s);
      expect(v.style).toBe('stub');
      await create(s, { code: 'LAMAU', style: 'la' }).expect(400);
      await place(s, 160000, { voucherCode: 'LAN20' }).expect(201);
      const used = await one(s, v.id);
      expect((await update(s, v.id, { ...inputOf(used), style: 'striped' }).expect(200)).body.style).toBe('striped');
      const content = PublicContent.parse((await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body);
      expect(content.vouchers[0]).toMatchObject({ code: 'LAN20', style: 'striped' });
    });

    it('dừng: khách không dùng được nữa, đơn cũ giữ nguyên, bấm hai lần không lỗi, không sửa được nữa', async () => {
      const s = await openShop();
      const v = await make(s);
      await place(s, 160000, { voucherCode: 'LAN20' }).expect(201);
      await stop(s, v.id).expect(200);
      await stop(s, v.id).expect(200);
      expect((await quote(s, { voucherCode: 'LAN20' }).expect(200)).body).toMatchObject({ total: 200000, voucherError: 'Mã LAN20 đã ngừng áp dụng.' });
      expect((await orders(s))[0]).toMatchObject({ discount: 40000, total: 160000, voucherCode: 'LAN20' });
      expect((await update(s, v.id, inputOf(v)).expect(409)).body.code).toBe('VOUCHER_STOPPED');
    });

    it('STAFF xem được, không tạo, sửa, dừng được; cửa hàng khác không thấy và không đụng được', async () => {
      const a = await openShop();
      const b = await openShop();
      const v = await make(a);
      await addMember(a.merchantId, b.userId, 'STAFF');
      const staff = { ...b, h: { ...b.h, 'x-merchant-id': a.merchantId } };
      expect((await list(staff).expect(200)).body.items).toHaveLength(1);
      await create(staff, { code: 'NHANVIEN' }).expect(403);
      await update(staff, v.id, inputOf(v)).expect(403);
      await stop(staff, v.id).expect(403);
      expect((await list(b).expect(200)).body.items).toEqual([]);
      await update(b, v.id, inputOf(v)).expect(404);
      await stop(b, v.id).expect(404);
      await http.get('/v1/manage/vouchers').expect(401);
      // Mã của cửa hàng này không dùng được ở cửa hàng khác.
      expect((await quote(b, { voucherCode: 'LAN20' }).expect(200)).body).toMatchObject({ total: 200000, voucherError: GUESS });

      await place(a, 160000, { voucherCode: 'LAN20' }).expect(201);
      const c = await appRoleClient();
      try {
        for (const t of ['vouchers', 'voucher_redemptions']) expect((await c.query(`SELECT 1 FROM ${t}`)).rowCount).toBe(0);
        await c.query("SELECT set_config('app.merchant_id', $1, false)", [b.merchantId]);
        for (const t of ['vouchers', 'voucher_redemptions']) {
          expect((await c.query(`SELECT 1 FROM ${t}`)).rowCount).toBe(0);
          await expect(c.query(`DELETE FROM ${t}`)).rejects.toThrow(/permission denied/);
        }
        await expect(
          c.query(`INSERT INTO vouchers (id, merchant_id, code, type, value, starts_at, ends_at) VALUES ($1, $2, 'LAUUUU', 'percent', 10, now(), now() + interval '1 day')`, [randomUUID(), a.merchantId]),
        ).rejects.toThrow(/row-level security/);
      } finally {
        await c.end();
      }
    });
  });

  describe('xem trước tiền', () => {
    it('không có mã nào thì câu trả lời y như trước khi có tính năng', async () => {
      const s = await openShop();
      const r = (await quote(s).expect(200)).body;
      expect(Object.keys(r).sort()).toEqual(['discount', 'fulfillment', 'lines', 'methods', 'notices', 'subtotal', 'total']);
    });

    it('kèm danh sách mã công khai, bớt nhiều nhất đứng đầu, không tự áp mã nào', async () => {
      const s = await openShop();
      await make(s, { code: 'GIAM10', type: 'amount', value: 10000 });
      await make(s, { code: 'VIP50', type: 'amount', value: 50000, minSubtotal: 320000 });
      await make(s, { code: 'LAN20' });
      await make(s, { code: 'ANDI', listed: false });
      await make(s, { code: 'SAPCO', startsAt: at(1) });
      await make(s, { code: 'DAHET', startsAt: at(-2), endsAt: at(-1) });
      const r = (await quote(s).expect(200)).body as OrderQuote;
      expect(OrderQuote.strict().safeParse(r).success).toBe(true);
      expect(r).toMatchObject({ discount: 0, total: 200000 });
      expect(r.voucherCode).toBeUndefined();
      expect(r.vouchers!.map((v) => [v.code, v.usable, v.saving, v.reason])).toEqual([
        ['LAN20', true, 40000, undefined],
        ['GIAM10', true, 10000, undefined],
        ['VIP50', false, undefined, 'Mua thêm 120.000đ'],
      ]);
    });

    it('gõ thường và thừa dấu cách vẫn nhận; mã ẩn gõ đúng thì dùng được nhưng không nằm trong danh sách', async () => {
      const s = await openShop();
      await make(s, { listed: false });
      const r = (await quote(s, { voucherCode: ' lan 20 ' }).expect(200)).body;
      expect(r).toMatchObject({ discount: 40000, total: 160000, voucherCode: 'LAN20' });
      expect(r.vouchers).toEqual([]);
      expect(r.voucherError).toBeUndefined();
    });

    it('miễn phí giao: phí về 0, tiền hàng không đổi', async () => {
      const s = await openShop();
      await http.put('/v1/manage/shipping').set(s.h).send({ delivery: true, pickup: true, fee: 15000 }).expect(200);
      await make(s, { code: 'FREESHIP', type: 'freeship' });
      expect((await quote(s, { voucherCode: 'FREESHIP' }).expect(200)).body).toMatchObject({ discount: 0, shippingFee: 0, total: 200000, voucherCode: 'FREESHIP' });
      expect((await quote(s, { voucherCode: 'FREESHIP', fulfillment: 'pickup' }).expect(200)).body).toMatchObject({ total: 200000, voucherError: 'Mã FREESHIP: chỉ dùng khi giao tận nơi.' });
      await place(s, 200000, { voucherCode: 'FREESHIP' }).expect(201);
      expect((await adminSql('SELECT o.discount, o.shipping_fee, r.amount FROM orders o JOIN voucher_redemptions r ON r.order_id = o.id')).rows).toEqual([{ discount: '0', shipping_fee: '0', amount: '15000' }]);
    });

    it('mã công khai chưa dùng được thì nói rõ vì sao; mã ẩn và mã không có thì cùng một câu', async () => {
      const s = await openShop();
      await make(s, { code: 'VIP50', minSubtotal: 320000 });
      await make(s, { code: 'SAPCO', startsAt: '2030-01-02T01:00:00.000Z', endsAt: '2030-02-02T01:00:00.000Z' });
      await make(s, { code: 'DAHET', startsAt: at(-2), endsAt: at(-1) });
      await make(s, { code: 'MAAN', minSubtotal: 320000, listed: false });
      const said = async (voucherCode: string) => (await quote(s, { voucherCode }).expect(200)).body.voucherError;
      expect(await said('VIP50')).toBe('Mua thêm 120.000đ để dùng mã VIP50.');
      expect(await said('SAPCO')).toBe('Mã SAPCO dùng được từ 08:00 02/01/2030.');
      expect(await said('DAHET')).toBe('Mã DAHET đã hết hạn.');
      expect(await said('MAAN')).toBe(GUESS);
      expect(await said('KHONGCO')).toBe(GUESS);
      expect(await said('ƯU ĐÃI!')).toBe(GUESS);
    });

    it('gõ sai nhiều lần thì mã ẩn không dò được nữa; mã công khai và người khác vẫn dùng bình thường', async () => {
      const s = await openShop();
      await make(s, { code: 'BIMAT', listed: false });
      await make(s, { code: 'LAN20' });
      const ask = async (voucherCode: string, addr?: string) => (await quote(s, { voucherCode }, addr).expect(200)).body;
      for (let n = 0; n < WRONG_LIMIT; n++) expect((await ask(`SAI${n}0`)).voucherError).toBe(GUESS);
      const said = 'Bạn đã nhập sai mã nhiều lần. Thử lại sau ít phút.';
      expect((await ask('SAILAN')).voucherError).toBe(said);
      expect(await ask('BIMAT')).toMatchObject({ voucherError: said, total: 200000 });
      expect((await place(s, 160000, { voucherCode: 'BIMAT' }).expect(409)).body.message).toContain(said);
      expect(await ask('LAN20')).toMatchObject({ voucherCode: 'LAN20', total: 160000 });
      expect(await ask('BIMAT', '10.9.9.9')).toMatchObject({ voucherCode: 'BIMAT', total: 160000 });
    });
  });

  describe('đặt đơn', () => {
    it('số của đơn bằng số của xem trước; đơn chép mã; khách, Portal, trang khách hàng cùng thấy', async () => {
      const s = await openShop();
      await http.put('/v1/manage/shipping').set(s.h).send({ delivery: true, pickup: false, fee: 15000, freeFrom: 200000 }).expect(200);
      await make(s);
      const q = (await quote(s, { voucherCode: 'LAN20' }).expect(200)).body;
      expect(q).toMatchObject({ subtotal: 200000, discount: 40000, shippingFee: 15000, total: 175000 });
      const r = (await place(s, q.total, { voucherCode: 'lan20' }).expect(201)).body;
      expect(OrderReceipt.strict().safeParse(r).success).toBe(true);
      for (const k of ['subtotal', 'discount', 'shippingFee', 'total', 'voucherCode']) expect(r[k]).toEqual(q[k]);
      const [o] = await orders(s);
      expect(o).toMatchObject({ voucherCode: 'LAN20', total: 175000 });
      await setStatus(s, o!.id, 'confirmed').expect(200);
      await setStatus(s, o!.id, 'done').expect(200);
      // BR-080: Tổng đã mua là tiền hàng sau khi giảm, không gồm phí giao.
      expect((await http.get('/v1/manage/customers').set(s.h).expect(200)).body.items[0].spent).toBe(160000);
    });

    it('khách không gửi mã (Mini App bản cũ) thì giá không đổi', async () => {
      const s = await openShop();
      await make(s);
      const old = { clientRef: randomUUID(), items: items(s), customer: LAN, expectedTotal: 200000 };
      const r = (await http.post('/v1/public/orders').query({ merchantId: s.merchantId }).send(old).expect(201)).body;
      expect(r).toMatchObject({ discount: 0, total: 200000 });
      expect(r.voucherCode).toBeUndefined();
      expect(await count('voucher_redemptions')).toBe(0);
    });

    it('mã hết hiệu lực lúc bấm Đặt: không tạo đơn, báo lý do và tổng mới; đặt lại không mã thì được', async () => {
      const s = await openShop();
      const v = await make(s);
      const clientRef = randomUUID();
      await stop(s, v.id).expect(200);
      const r = await place(s, 160000, { voucherCode: 'LAN20', clientRef }).expect(409);
      expect(r.body).toMatchObject({ code: 'VOUCHER_INVALID', message: 'Mã LAN20 đã ngừng áp dụng. Tổng mới 200.000đ, xem lại rồi đặt.' });
      expect(await count('orders')).toBe(0);
      expect(await count('customers')).toBe(0);
      await place(s, 200000, { clientRef }).expect(201);
    });

    it('mỗi khách một lần theo số điện thoại; gửi lại cùng đơn không mất thêm lượt', async () => {
      const s = await openShop();
      const v = await make(s);
      const clientRef = randomUUID();
      const first = (await place(s, 160000, { voucherCode: 'LAN20', clientRef }).expect(201)).body;
      expect((await place(s, 160000, { voucherCode: 'LAN20', clientRef }).expect(201)).body.code).toBe(first.code);
      expect((await one(s, v.id)).used).toBe(1);
      const again = await place(s, 160000, { voucherCode: 'LAN20', customer: { ...LAN, phone: '+84 901 234 567' } }).expect(409);
      expect(again.body).toMatchObject({ code: 'VOUCHER_INVALID', message: 'Số điện thoại này đã dùng hết lượt của mã LAN20. Tổng mới 200.000đ, xem lại rồi đặt.', issues: [{ path: ['voucherCode'], message: 'CUSTOMER_LIMIT' }] });
      await place(s, 160000, { voucherCode: 'LAN20', customer: { ...LAN, phone: '0909999999' } }).expect(201);
    });

    it('còn một lượt, hai đơn cùng lúc: đúng một đơn được giảm; hủy đơn thì lượt quay lại', async () => {
      const s = await openShop();
      const v = await make(s, { totalLimit: 1 });
      // Giữ dòng mã tới khi cả hai đơn cùng đang chờ, để chắc chắn hai đơn chạy chồng nhau thật.
      const gate = new Client({ connectionString: TEST_DB_ADMIN_URL });
      await gate.connect();
      try {
        await gate.query('BEGIN');
        await gate.query('SELECT 1 FROM vouchers FOR UPDATE');
        const both = Promise.all(['0901234561', '0901234562'].map((phone) => place(s, 160000, { voucherCode: 'LAN20', customer: { ...LAN, phone } }).then((r) => r)));
        await waitForLocked(2);
        await gate.query('COMMIT');
        const rs = await both;
        expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
        expect(rs.find((r) => r.status === 409)!.body).toMatchObject({ code: 'VOUCHER_INVALID', message: 'Mã LAN20 vừa hết lượt. Tổng mới 200.000đ, xem lại rồi đặt.' });
      } finally {
        await gate.end();
      }
      expect(await one(s, v.id)).toMatchObject({ used: 1, status: 'used_up' });
      // Hết lượt thì khách không còn thấy.
      expect((await quote(s).expect(200)).body.vouchers).toBeUndefined();
      await setStatus(s, (await orders(s))[0]!.id, 'cancelled').expect(200);
      expect(await one(s, v.id)).toMatchObject({ used: 0, status: 'running' });
      await place(s, 160000, { voucherCode: 'LAN20', customer: { ...LAN, phone: '0901234563' } }).expect(201);
      expect((await adminSql('SELECT count(*)::int AS n FROM voucher_redemptions WHERE released_at IS NULL')).rows[0].n).toBe(1);
    }, 20_000);

    it('nhiều đơn cùng lúc, cùng một số điện thoại: không vượt mức mỗi khách', async () => {
      const s = await openShop();
      await make(s, { perCustomerLimit: 2 });
      const rs = await Promise.all(Array.from({ length: 6 }, () => place(s, 160000, { voucherCode: 'LAN20' }).then((r) => r.status)));
      expect(rs.sort()).toEqual([201, 201, 409, 409, 409, 409]);
    });

    it('giá hoặc mức giảm vừa đổi thì vẫn chặn bằng tổng tiền khách đang thấy', async () => {
      const s = await openShop();
      const v = await make(s);
      await update(s, v.id, { ...inputOf(v), value: 10 }).expect(200);
      expect((await place(s, 160000, { voucherCode: 'LAN20' }).expect(409)).body.code).toBe('PRICE_CHANGED');
      await place(s, 180000, { voucherCode: 'LAN20' }).expect(201);
    });

    it('đơn được giảm hết còn 0đ vẫn đặt được, trả khi nhận', async () => {
      const s = await openShop();
      await make(s, { value: 100 });
      expect((await place(s, 0, { voucherCode: 'LAN20' }).expect(201)).body).toMatchObject({ total: 0, discount: 200000 });
    });
  });

  it('trang Ưu đãi: nội dung công khai chỉ kèm mã đang chạy, không kèm mã ẩn và số lượt', async () => {
    const s = await openShop();
    await make(s, { name: 'Tri ân', maxDiscount: 50000, minSubtotal: 199000, totalLimit: 9 });
    await make(s, { code: 'MAAN', listed: false });
    await make(s, { code: 'SAPCO', startsAt: at(1) });
    const r = (await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body;
    expect(PublicContent.safeParse(r).success).toBe(true);
    expect(r.vouchers).toEqual([{ code: 'LAN20', name: 'Tri ân', type: 'percent', value: 20, maxDiscount: 50000, minSubtotal: 199000, endsAt: expect.any(String), style: 'stub' }]);
  });
});
