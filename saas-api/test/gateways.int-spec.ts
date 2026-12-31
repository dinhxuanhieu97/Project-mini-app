import { disableFeature, enableFeature } from './feature-fixture';
import { setMerchantStatus } from './helpers';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BankTransaction, GatewayPayment, ManageOrder, OrderReceipt } from '@saas/schema';
import { createHmac, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { GatewaysService } from '../src/payments/gateways.service';
import { TEST_CORS_ORIGIN, TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

const hmac = (key: string, text: string) => createHmac('sha256', key).update(text).digest('hex');
// Khóa giả, chỉ dùng trong test.
const KEYS = { appId: '2554', key1: 'test-key-1-aaaaaaaa', key2: 'test-key-2-bbbbbbbb' };
const NEW_KEYS = { appId: '9999', key1: 'test-key-1-cccccccc', key2: 'test-key-2-dddddddd' };

/** ZaloPay giả: kiểm chữ ký như thật, nhớ đơn đã tạo. */
class FakeZaloPay {
  orders = new Map<string, { appId: string; amount: number; paid?: { amount: number; id: number } }>();
  calls: { path: string; body: any }[] = [];
  mode: 'ok' | 'down' | 'busy' = 'ok';
  delayMs = 0;
  private nextId = 261223000000001;
  private keys = new Map([KEYS, NEW_KEYS].map((k) => [k.appId, k]));

  fetch = (async (url: string, init: RequestInit) => {
    const path = String(url).split('/').at(-1)!;
    const body = JSON.parse(String(init.body));
    this.calls.push({ path, body });
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.mode === 'down') throw new Error('mất mạng');
    return new Response(JSON.stringify(this.mode === 'busy' ? { return_code: 2, sub_return_code: -500 } : this.reply(path, body)));
  }) as unknown as typeof fetch;

  private reply(path: string, b: any) {
    const k = this.keys.get(String(b.app_id));
    const text = path === 'create' ? [b.app_id, b.app_trans_id, b.app_user, b.amount, b.app_time, b.embed_data, b.item] : [b.app_id, b.app_trans_id, k?.key1];
    if (!k || b.mac !== hmac(k.key1, text.join('|'))) return { return_code: 2, sub_return_code: -402 };
    if (path === 'create') {
      this.orders.set(b.app_trans_id, { appId: k.appId, amount: b.amount });
      return { return_code: 1, sub_return_code: 1, qr_code: `QR:${b.app_trans_id}`, order_url: 'https://zalopay.test/o' };
    }
    const o = this.orders.get(b.app_trans_id);
    if (!o) return { return_code: 2, sub_return_code: -101 };
    return o.paid ? { return_code: 1, amount: o.paid.amount, zp_trans_id: o.paid.id, server_time: Date.now() - 1000 } : { return_code: 3, sub_return_code: -49, is_processing: true };
  }

  /** Khách trả tiền; trả về lời báo ZaloPay sẽ gửi. */
  pay(transId: string, amount?: number) {
    const o = this.orders.get(transId)!;
    o.paid ??= { amount: amount ?? o.amount, id: this.nextId++ };
    const data = JSON.stringify({ app_id: Number(o.appId), app_trans_id: transId, amount: o.paid.amount, zp_trans_id: o.paid.id, server_time: Date.now() - 1000 });
    return { data, mac: hmac(this.keys.get(o.appId)!.key2, data), type: 1 };
  }
}

describe('Trả qua ZaloPay', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let zalo: FakeZaloPay;
  let clock: TestClock;

  beforeAll(async () => {
    clock = new TestClock();
    app = await createTestApp({
      orders: { perIp: 1000, perPhonePerHour: 100 },
      gateways: { zalopay: 'sandbox', perIp: 1000, now: () => clock.now(), fetch: ((u: string, i: RequestInit) => zalo.fetch(u, i)) as typeof fetch },
    });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    zalo = new FakeZaloPay();
    await resetDb();
  });

  const connect = (s: Shop, patch: object = {}) => http.put('/v1/manage/payments/gateways/zalopay').set(s.h).send({ ...KEYS, password: s.password, ...patch });
  async function openShop() {
    const s = await enableFeature(await registerShop(http), 'wallet_gateways');
    await publishDraft(http, s.appId, s.h);
    return s;
  }
  async function zaloShop() {
    const s = await openShop();
    await connect(s).expect(200);
    return s;
  }
  async function order(s: Shop, price: number, paymentMethod = 'zalopay') {
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price } }).expect(201)).body;
    const clientRef = randomUUID();
    const res = await http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef, items: [{ productId: p.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: price, paymentMethod });
    return { clientRef, res };
  }
  const pay = (s: Shop, ref: string) => http.post(`/v1/public/orders/${ref}/payments`).query({ merchantId: s.merchantId });
  async function code(s: Shop, ref: string) {
    const body = (await pay(s, ref).expect(200)).body;
    return { ...body, transId: body.qrContent.slice(3) as string };
  }
  const notify = async (s: Shop, body: unknown) => (await http.post('/v1/public/webhooks/zalopay').query({ merchantId: s.merchantId }).send(body as object).expect(200)).body.return_code;
  const receipt = async (s: Shop, ref: string) => (await http.get(`/v1/public/orders/${ref}`).query({ merchantId: s.merchantId }).expect(200)).body;
  const transactions = async (s: Shop) => (await http.get('/v1/manage/payments/transactions').set(s.h).expect(200)).body.items;
  const orders = async (s: Shop) => (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items;
  const sweep = () => app.get(GatewaysService).checkDue();
  async function sql(text: string, args: unknown[] = []) {
    const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await c.connect();
    try {
      return (await c.query(text, args)).rows;
    } finally {
      await c.end();
    }
  }

  it('Tắt cổng giữa lúc thanh toán vẫn ghi tiền đơn đang chờ', async () => {
    const s = await zaloShop();
    const o = await order(s, 100000);
    const body = zalo.pay((await pay(s,o.clientRef).expect(200)).body.qrContent.slice(3));
    const second = await order(s, 100000);
    await disableFeature(s,'wallet_gateways');
    await pay(s,o.clientRef).expect(200);
    for (const r of [connect(s),pay(s,second.clientRef)])
      expect((await r.expect(403)).body.code).toBe('FEATURE_DISABLED');
    // S554: màn đặt đơn mở từ trước vẫn gửi cổng ví; không được nhận đơn không ai trả được.
    const count = (await orders(s)).length;
    const late = await order(s, 100000);
    expect(late.res.status).toBe(409);
    expect(late.res.body.code).toBe('PAYMENT_UNAVAILABLE');
    expect((await orders(s)).length).toBe(count);
    expect(await notify(s,body)).toBe(1);
    expect(await receipt(s, o.clientRef)).toMatchObject({paymentStatus:'paid', paidAmount:100000});
    await http.delete('/v1/manage/payments/gateways/zalopay').set(s.h).send({password:s.password}).expect(200);
  });

  it('A2: tạm ngưng giữa lúc thanh toán vẫn ghi tiền đơn đang chờ', async () => {
    const s = await zaloShop();
    const o = await order(s, 100000);
    const body = zalo.pay((await pay(s,o.clientRef).expect(200)).body.qrContent.slice(3));
    await setMerchantStatus(s.merchantId, 'suspended');
    expect(await notify(s,body)).toBe(1);
    await setMerchantStatus(s.merchantId, 'active');
    expect(await receipt(s, o.clientRef)).toMatchObject({paymentStatus:'paid', paidAmount:100000});
  });

  describe('kết nối', () => {
    it('chỉ mời khách khi shop đã nối; khóa không bao giờ trả lại và nằm trong DB ở dạng mã hóa', async () => {
      const s = await openShop();
      const options = async () => (await http.get('/v1/public/payment-options').query({ merchantId: s.merchantId }).expect(200)).body;
      expect(await options()).toEqual({ bankTransfer: false, gateways: [] });
      expect((await order(s, 1000)).res.body.code).toBe('PAYMENT_UNAVAILABLE');
      const saved = await connect(s).expect(200);
      const read = await http.get('/v1/manage/payments/gateways').set(s.h).expect(200);
      expect(read.body).toEqual({ available: ['zalopay'], sandbox: ['zalopay'], gateways: [{ provider: 'zalopay', publicId: KEYS.appId, connectedAt: expect.any(String), rejected: false, callbackRejected: false }] });
      const stored = JSON.stringify(await sql('SELECT * FROM payment_gateways'));
      for (const text of [saved.text, read.text, stored]) for (const k of [KEYS.key1, KEYS.key2]) expect(text).not.toContain(k);
      expect(await options()).toEqual({ bankTransfer: false, gateways: ['zalopay'] });
      expect((await http.get('/v1/manage/setup').set(s.h).expect(200)).body.bankAccount).toBe(true);
    });

    it('sai khóa, sai mật khẩu, thiếu trường hay mất mạng thì không lưu', async () => {
      const s = await openShop();
      expect((await connect(s, { key1: 'sai-khoa-mot' }).expect(400)).body.code).toBe('GATEWAY_REJECTED');
      expect((await connect(s, { password: 'sai-mat-khau' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
      expect((await connect(s, { key2: KEYS.key1 }).expect(400)).body.issues[0].path).toEqual(['key2']);
      expect((await connect(s, { appId: 'abc' }).expect(400)).body.issues[0].path).toEqual(['appId']);
      for (const mode of ['down', 'busy'] as const) {
        zalo.mode = mode;
        expect((await connect(s).expect(502)).body.code).toBe('GATEWAY_UNREACHABLE');
      }
      await http.put('/v1/manage/payments/gateways/momo').set(s.h).send({}).expect(404);
      expect(await sql('SELECT 1 FROM payment_gateways')).toHaveLength(0);
    });

    it('ADMIN xem được nhưng không đổi được, STAFF không xem được', async () => {
      const s = await zaloShop();
      for (const [role, status] of [['ADMIN', 200], ['STAFF', 403]] as const) {
        const m = await registerShop(http);
        await addMember(s.merchantId, m.userId, role);
        const as = { ...m, h: { ...m.h, 'x-merchant-id': s.merchantId } } as Shop;
        await http.get('/v1/manage/payments/gateways').set(as.h).expect(status);
        await connect(as).expect(403);
        await http.delete('/v1/manage/payments/gateways/zalopay').set(as.h).send({ password: m.password }).expect(403);
      }
    });

    it('hai lượt lưu cùng lúc chỉ còn một kết nối đang dùng', async () => {
      const s = await openShop();
      await Promise.all([connect(s).expect(200), connect(s, NEW_KEYS).expect(200)]);
      expect(await sql('SELECT 1 FROM payment_gateways WHERE retired_at IS NULL')).toHaveLength(1);
    });
  });

  it('khách trả xong thì đơn tự "Đã thanh toán"; báo lặp không cộng hai lần', async () => {
    const s = await zaloShop();
    const o = await order(s, 100000);
    expect(o.res.status).toBe(201);
    expect(OrderReceipt.strict().safeParse(o.res.body).success).toBe(true);
    expect(o.res.body).toMatchObject({ paymentMethod: 'zalopay', paymentStatus: 'unpaid' });
    expect(o.res.body.gatewayPayment).toBeUndefined();

    const first = (await pay(s, o.clientRef).expect(200)).body;
    expect(GatewayPayment.strict().safeParse(first).success).toBe(true);
    expect(first).toMatchObject({ provider: 'zalopay', amount: 100000 });
    expect(first.expiresIn).toBeGreaterThan(890);
    // Gọi lại và mở lại đơn đều thấy đúng mã đó, không tạo thêm bên ZaloPay.
    expect((await pay(s, o.clientRef).expect(200)).body.qrContent).toBe(first.qrContent);
    expect((await receipt(s, o.clientRef)).gatewayPayment.qrContent).toBe(first.qrContent);
    const sent = zalo.calls.filter((c) => c.path === 'create');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body.callback_url).toContain(`/v1/public/webhooks/zalopay?merchantId=${s.merchantId}`);
    for (const personal of ['Nguyễn An', '0912345678', 'Lê Lợi']) expect(JSON.stringify(sent[0]!.body)).not.toContain(personal);

    const cb = zalo.pay(first.qrContent.slice(3));
    expect([await notify(s, cb), await notify(s, cb)]).toEqual([1, 1]);
    const done = await receipt(s, o.clientRef);
    expect(done).toMatchObject({ paymentStatus: 'paid', paidAmount: 100000, status: 'new' });
    expect(done.gatewayPayment).toBeUndefined();
    const list = await transactions(s);
    expect(list).toHaveLength(1);
    expect(BankTransaction.strict().safeParse(list[0]).success).toBe(true);
    expect(list[0]).toMatchObject({ source: 'zalopay', amount: 100000, orderCode: o.res.body.code, accountNumber: KEYS.appId });
    expect(ManageOrder.safeParse((await orders(s))[0]).success).toBe(true);
    expect((await pay(s, o.clientRef).expect(409)).body.code).toBe('ORDER_CLOSED');
  });

  it('nhiều lời báo và lần hỏi lại cùng lúc chỉ ghi một khoản', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    const { transId } = await code(s, o.clientRef);
    const cb = zalo.pay(transId);
    await sql("UPDATE payment_intents SET next_check_at = '2020-01-01'");
    await Promise.all([notify(s, cb), notify(s, cb), sweep(), notify(s, cb), sweep()]);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
    expect((await transactions(s)).map((t: any) => [t.amount, t.review])).toEqual([[5000, undefined]]);
  });

  it('lời báo giả bị từ chối: sai chữ ký, sửa số tiền, mã lạ, gửi nhầm shop', async () => {
    const s = await zaloShop();
    const other = await zaloShop();
    const o = await order(s, 5000);
    const { transId } = await code(s, o.clientRef);
    const cb = zalo.pay(transId);
    const signedWith = (key: string, data: string) => ({ data, mac: hmac(key, data), type: 1 });
    const forged = [
      { ...cb, mac: 'x' },
      { ...cb, data: cb.data.replace('5000', '9000') },
      signedWith(KEYS.key1, cb.data),
      signedWith(KEYS.key2, cb.data.replace('2554', '1111')),
      signedWith(KEYS.key2, cb.data.replace(transId, '261223_khac')),
      {},
      { data: '{', mac: '' },
    ];
    for (const f of forged) expect(await notify(s, f)).toBe(-1);
    // Cùng khóa nhưng là khoản của shop khác: RLS không cho thấy.
    expect(await notify(other, cb)).toBe(-1);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
    await http.post('/v1/public/webhooks/zalopay').query({ merchantId: 'x' }).send(cb).expect(400);
  });

  it('không nhận được lời báo thì tác vụ nền tự hỏi lại và ghi nhận', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    const { transId } = await code(s, o.clientRef);
    expect(await sweep()).toBe(0);
    clock.advance(61_000);
    expect(await sweep()).toBe(1);
    zalo.pay(transId);
    expect(await sweep()).toBe(0);
    clock.advance(61_000);
    expect(await sweep()).toBe(1);
    expect((await receipt(s, o.clientRef)).paymentStatus).toBe('paid');
    clock.advance(600 * 1000);
    expect(await sweep()).toBe(0);
  });

  it('hết hạn thì tạo được mã mới; khoản trả muộn vào mã cũ vẫn được ghi nhận', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    const old = await code(s, o.clientRef);
    clock.advance(14 * 60 * 1000);
    const fresh = await code(s, o.clientRef);
    expect(fresh.transId).not.toBe(old.transId);
    expect((await receipt(s, o.clientRef)).gatewayPayment.qrContent).toBe(fresh.qrContent);
    zalo.orders.delete(fresh.transId);
    clock.advance(20 * 60 * 1000);
    zalo.pay(old.transId);
    await sweep();
    expect((await receipt(s, o.clientRef)).paymentStatus).toBe('paid');
    expect((await sql('SELECT status, next_check_at FROM payment_intents ORDER BY id')).map((r) => [r.status, r.next_check_at])).toEqual([['paid', null], ['expired', null]]);
  });

  it('ZaloPay lỗi lúc hỏi lại thì không bỏ khoản đang chờ', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    const { transId } = await code(s, o.clientRef);
    for (const mode of ['busy', 'down'] as const) {
      zalo.mode = mode;
      clock.advance(20 * 60 * 1000);
      expect(await sweep()).toBe(1);
    }
    zalo.mode = 'ok';
    zalo.pay(transId);
    clock.advance(6 * 60 * 1000);
    await sweep();
    expect((await receipt(s, o.clientRef)).paymentStatus).toBe('paid');
  });

  it('không tạo được mã thì đơn vẫn còn và khách thử lại được', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    zalo.mode = 'down';
    expect((await pay(s, o.clientRef).expect(502)).body.code).toBe('GATEWAY_ERROR');
    expect((await receipt(s, o.clientRef)).gatewayPayment).toBeUndefined();
    zalo.mode = 'ok';
    await pay(s, o.clientRef).expect(200);
  });

  it('hai lượt xin mã cùng lúc chỉ tạo một mã bên ZaloPay', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    zalo.delayMs = 200;
    const got = await Promise.all([pay(s, o.clientRef), pay(s, o.clientRef)]);
    expect(got.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(got.find((r) => r.status === 409)!.body.code).toBe('PAYMENT_CREATING');
    expect(zalo.orders.size).toBe(1);
  });

  it('một đơn xin mã quá nhiều lần thì bị chặn', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    zalo.mode = 'down';
    for (let n = 0; n < 12; n++) await pay(s, o.clientRef).expect(502);
    await pay(s, o.clientRef).expect(429);
  });

  it('cổng từ chối khóa lúc tạo mã thì shop thấy cảnh báo; tạo được lại thì hết', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    const rejected = async () => (await http.get('/v1/manage/payments/gateways').set(s.h).expect(200)).body.gateways[0].rejected;
    const real = zalo.fetch;
    zalo.fetch = (async () => new Response(JSON.stringify({ return_code: 2, sub_return_code: -402 }))) as typeof fetch;
    await pay(s, o.clientRef).expect(502);
    expect(await rejected()).toBe(true);
    zalo.fetch = real;
    await pay(s, o.clientRef).expect(200);
    expect(await rejected()).toBe(false);
  });

  describe('Key 2 nhập sai (S438)', () => {
    const wrong = async (s: Shop) => (await http.get('/v1/manage/payments/gateways').set(s.h).expect(200)).body.gateways[0].callbackRejected;

    it('lời báo bị từ chối thì hỏi lại ngay lượt sau; tiền có thật thì nhắc chủ shop; nối lại đúng khóa thì hết', async () => {
      const s = await openShop();
      await connect(s, { key2: 'khoa-hai-nhap-sai-1' }).expect(200);
      const o = await order(s, 5000);
      expect(await notify(s, zalo.pay((await code(s, o.clientRef)).transId))).toBe(-1);
      expect(await wrong(s)).toBe(false);
      await sweep();
      expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
      expect(await wrong(s)).toBe(true);
      await connect(s).expect(200);
      expect(await wrong(s)).toBe(false);
    });

    it('lời báo giả không gây cảnh báo và chỉ làm hỏi sớm một lần', async () => {
      const s = await zaloShop();
      const o = await order(s, 5000);
      const { transId } = await code(s, o.clientRef);
      const asked = () => zalo.calls.filter((c) => c.path === 'query' && c.body.app_trans_id === transId).length;
      const data = JSON.stringify({ app_id: Number(KEYS.appId), app_trans_id: transId, amount: 5000, zp_trans_id: 1, server_time: 1 });
      const forged = { data, mac: 'gia', type: 1 };
      for (let n = 0; n < 3; n++) {
        expect(await notify(s, forged)).toBe(-1);
        await sweep();
      }
      expect(asked()).toBe(1);
      expect(await notify(s, zalo.pay(transId))).toBe(1);
      expect([await wrong(s), (await receipt(s, o.clientRef)).paymentStatus]).toEqual([false, 'paid']);
    });

    it('lời báo đúng tới sau lần hỏi lại thì tự hết nhắc', async () => {
      const s = await zaloShop();
      const o = await order(s, 5000);
      const real = zalo.pay((await code(s, o.clientRef)).transId);
      expect(await notify(s, { ...real, mac: 'gia' })).toBe(-1);
      await sweep();
      expect(await wrong(s)).toBe(true);
      expect(await notify(s, real)).toBe(1);
      expect(await wrong(s)).toBe(false);
      expect(await receipt(s, o.clientRef)).toMatchObject({ paidAmount: 5000 });
    });
  });

  it('đơn đã hủy mà tiền vẫn về, hoặc số tiền lệch, thì ghi lại để shop kiểm tra', async () => {
    const s = await zaloShop();
    const o = await order(s, 5000);
    const { transId } = await code(s, o.clientRef);
    await http.put(`/v1/manage/orders/${(await orders(s))[0].id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
    expect((await receipt(s, o.clientRef)).gatewayPayment).toBeUndefined();
    await pay(s, o.clientRef).expect(409);
    expect(await notify(s, zalo.pay(transId))).toBe(1);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paidAmount: 0 });

    const short = await order(s, 9000);
    expect(await notify(s, zalo.pay((await code(s, short.clientRef)).transId, 4000))).toBe(1);
    expect(await receipt(s, short.clientRef)).toMatchObject({ paymentStatus: 'partial', paidAmount: 4000 });
    expect((await transactions(s)).map((t: any) => [t.amount, t.review])).toEqual([[4000, 'AMOUNT_MISMATCH'], [5000, 'ORDER_CLOSED']]);
    expect((await code(s, short.clientRef)).amount).toBe(5000);
  });

  it('khách vừa chuyển khoản vừa trả ZaloPay: không cộng quá tổng đơn, khoản dư được báo', async () => {
    const s = await zaloShop();
    const key = (await http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: '0000011111', accountName: 'X', password: s.password }).expect(200)).body.webhookKey;
    const o = await order(s, 5000);
    const { transId } = await code(s, o.clientRef);
    const hook = http
      .post('/v1/public/webhooks/sepay')
      .query({ merchantId: s.merchantId })
      .set('authorization', `Apikey ${key}`)
      .send({ id: 1, gateway: 'MBBank', transactionDate: '2026-01-05 10:00:00', accountNumber: '0000011111', content: o.res.body.code.replace('-', ''), transferType: 'in', transferAmount: 5000 });
    await Promise.all([hook.expect(200), notify(s, zalo.pay(transId))]);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
    const list = await transactions(s);
    expect(list.map((t: any) => t.source).sort()).toEqual(['bank', 'zalopay']);
    expect(list.map((t: any) => t.review).filter(Boolean)).toEqual(['OVERPAID']);
  });

  it('đổi khóa hoặc ngừng nhận giữa chừng: mã đã đưa khách vẫn ghi nhận được, đơn mới theo khóa mới', async () => {
    const s = await zaloShop();
    const a = await order(s, 5000);
    const b = await order(s, 6000);
    const [oldA, oldB] = [await code(s, a.clientRef), await code(s, b.clientRef)];
    await connect(s, NEW_KEYS).expect(200);
    expect(await notify(s, zalo.pay(oldA.transId))).toBe(1);
    const fresh = await code(s, b.clientRef);
    expect(zalo.orders.get(fresh.transId)!.appId).toBe(NEW_KEYS.appId);

    await http.delete('/v1/manage/payments/gateways/zalopay').set(s.h).send({ password: 'sai-mat-khau' }).expect(400);
    const off = await http.delete('/v1/manage/payments/gateways/zalopay').set(s.h).send({ password: s.password }).expect(200);
    expect(off.body.gateways).toEqual([]);
    expect((await order(s, 1000)).res.body.code).toBe('PAYMENT_UNAVAILABLE');
    expect((await pay(s, b.clientRef).expect(409)).body.code).toBe('PAYMENT_UNAVAILABLE');
    zalo.pay(oldB.transId);
    clock.advance(61_000);
    await sweep();
    expect([(await receipt(s, a.clientRef)).paymentStatus, (await receipt(s, b.clientRef)).paymentStatus]).toEqual(['paid', 'paid']);
    await http.delete('/v1/manage/payments/gateways/zalopay').set(s.h).send({ password: s.password }).expect(404);
  });

  it('khóa của cổng đã nghỉ quá 2 ngày bị xóa hẳn', async () => {
    const s = await zaloShop();
    await connect(s, NEW_KEYS).expect(200);
    await sweep();
    expect(await sql('SELECT 1 FROM payment_gateways WHERE secrets_enc IS NULL')).toHaveLength(0);
    await sql("UPDATE payment_gateways SET retired_at = now() - interval '3 days' WHERE retired_at IS NOT NULL");
    await sweep();
    expect((await sql('SELECT public_id FROM payment_gateways WHERE secrets_enc IS NULL')).map((r) => r.public_id)).toEqual([KEYS.appId]);
  });

  describe('mở trong Zalo (S432)', () => {
    const ZALO = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Zalo iOS/640 ZaloTheme/light';
    const inZalo = (r: request.Test) => r.set('user-agent', ZALO);
    const seen = async (s: Shop, ref: string) => OrderReceipt.parse((await inZalo(http.get(`/v1/public/orders/${ref}`).query({ merchantId: s.merchantId })).expect(200)).body);
    const addBank = (s: Shop) => http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: '0000011111', accountName: 'SHOP', password: s.password }).expect(200);

    it('không mời cổng nào, từ chối đơn chọn cổng; COD và chuyển khoản như cũ; bản web giữ đủ', async () => {
      const s = await zaloShop();
      await addBank(s);
      const options = () => http.get('/v1/public/payment-options').query({ merchantId: s.merchantId });
      expect((await inZalo(options()).expect(200)).body).toEqual({ bankTransfer: true, gateways: [] });
      expect((await options().expect(200)).body).toEqual({ bankTransfer: true, gateways: ['zalopay'] });
      const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price: 5000 } }).expect(201)).body;
      const place = (paymentMethod: string) =>
        inZalo(http.post('/v1/public/orders').query({ merchantId: s.merchantId })).send({ clientRef: randomUUID(), items: [{ productId: p.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: 5000, paymentMethod });
      expect((await place('zalopay').expect(409)).body).toMatchObject({ code: 'PAYMENT_UNAVAILABLE', message: expect.stringContaining('Trong Zalo') });
      expect(await orders(s)).toHaveLength(0);
      expect((await place('bank').expect(201)).body.transfer.amount).toBe(5000);
      expect((await place('cod').expect(201)).body.gatewayBlocked).toBeUndefined();
    });

    it('link web của shop mở trong app Zalo: vẫn mời, đặt và lấy mã như bản web (S437)', async () => {
      const s = await zaloShop();
      const link = (r: request.Test) => inZalo(r).set('origin', TEST_CORS_ORIGIN);
      const mini = (r: request.Test) => inZalo(r).set('origin', 'https://h5.zdn.vn');
      const options = () => http.get('/v1/public/payment-options').query({ merchantId: s.merchantId });
      expect((await link(options()).expect(200)).body.gateways).toEqual(['zalopay']);
      expect((await mini(options()).expect(200)).body.gateways).toEqual([]);
      const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price: 5000 } }).expect(201)).body;
      const clientRef = randomUUID();
      const body = { clientRef, items: [{ productId: p.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: 5000, paymentMethod: 'zalopay' };
      const place = () => http.post('/v1/public/orders').query({ merchantId: s.merchantId });
      await mini(place()).send({ ...body, clientRef: randomUUID() }).expect(409);
      await link(place()).send(body).expect(201);
      await mini(pay(s, clientRef)).expect(409);
      await link(pay(s, clientRef)).expect(200);
      const read = () => http.get(`/v1/public/orders/${clientRef}`).query({ merchantId: s.merchantId });
      expect((await link(read()).expect(200)).body).toMatchObject({ gatewayPayment: { provider: 'zalopay' } });
      expect((await mini(read()).expect(200)).body).toMatchObject({ gatewayBlocked: true });
    });

    it('đơn cũ đã chọn cổng: có tài khoản ngân hàng thì đưa mã chuyển khoản, tiền về vẫn khớp đơn', async () => {
      const s = await zaloShop();
      const key = (await addBank(s)).body.webhookKey;
      const { clientRef, res } = await order(s, 5000);
      await code(s, clientRef);
      expect((await inZalo(pay(s, clientRef)).expect(409)).body.code).toBe('PAYMENT_UNAVAILABLE');
      const r = await seen(s, clientRef);
      expect(r).toMatchObject({ gatewayBlocked: true, transfer: { accountNumber: '0000011111', amount: 5000 } });
      expect(r.gatewayPayment).toBeUndefined();
      // Mở trên web thì vẫn trả bằng cổng, không đưa mã chuyển khoản.
      const web = await receipt(s, clientRef);
      expect(web).toMatchObject({ gatewayPayment: { provider: 'zalopay' } });
      expect([web.transfer, web.gatewayBlocked]).toEqual([undefined, undefined]);

      await http.post('/v1/public/webhooks/sepay').query({ merchantId: s.merchantId }).set('authorization', `Apikey ${key}`)
        .send({ id: 1, transactionDate: '2026-12-24 10:00:00', accountNumber: '0000011111', content: r.transfer!.content, transferType: 'in', transferAmount: 5000 }).expect(200);
      const paid = await seen(s, clientRef);
      expect(paid).toMatchObject({ code: res.body.code, paymentStatus: 'paid' });
      expect([paid.transfer, paid.gatewayBlocked]).toEqual([undefined, undefined]);
    });

    it('đơn cũ, shop nhận bằng VietinBank có số VA: mã chuyển khoản dùng số VA và có SEVQR, tiền về vẫn khớp', async () => {
      const s = await zaloShop();
      const key = (await http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'VietinBank', accountNumber: '0000011111', vaNumber: 'VA999', accountName: 'SHOP', password: s.password }).expect(200)).body.webhookKey;
      const { clientRef } = await order(s, 5000);
      const t = (await seen(s, clientRef)).transfer!;
      expect(t).toMatchObject({ accountNumber: 'VA999', amount: 5000 });
      expect(t.content).toMatch(/^SEVQR DH/);
      await http.post('/v1/public/webhooks/sepay').query({ merchantId: s.merchantId }).set('authorization', `Apikey ${key}`)
        .send({ id: 1, transactionDate: '2026-12-24 10:00:00', accountNumber: '0000011111', subAccount: 'VA999', content: t.content, transferType: 'in', transferAmount: 5000 }).expect(200);
      expect(await seen(s, clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
    });

    it('đơn cũ mà shop chưa có tài khoản ngân hàng: chỉ báo là chưa trả được trong Zalo; đơn đã hủy thì thôi', async () => {
      const s = await zaloShop();
      const { clientRef } = await order(s, 5000);
      const r = await seen(s, clientRef);
      expect([r.gatewayBlocked, r.transfer, r.gatewayPayment]).toEqual([true, undefined, undefined]);
      await http.put(`/v1/manage/orders/${(await orders(s))[0].id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
      expect((await seen(s, clientRef)).gatewayBlocked).toBeUndefined();
    });
  });

  it('đơn trả khi nhận không xin được mã; mã của shop khác không thấy đơn', async () => {
    const s = await zaloShop();
    const other = await zaloShop();
    const cod = await order(s, 5000, 'cod');
    expect((await pay(s, cod.clientRef).expect(409)).body.code).toBe('PAYMENT_UNAVAILABLE');
    const o = await order(s, 5000);
    await pay(other, o.clientRef).expect(404);
    await pay(s, 'x').expect(400);
  });

  it('role ứng dụng không đọc chéo shop, không xóa và không sửa được số tiền', async () => {
    const s = await zaloShop();
    const other = await zaloShop();
    await code(s, (await order(s, 5000)).clientRef);
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.merchant_id', $1, false)", [other.merchantId]);
      expect((await c.query('SELECT 1 FROM payment_intents')).rowCount).toBe(0);
      expect((await c.query('SELECT merchant_id FROM payment_gateways')).rows).toEqual([{ merchant_id: other.merchantId }]);
      for (const q of ['UPDATE payment_intents SET amount = 1', 'DELETE FROM payment_intents', 'DELETE FROM payment_gateways', "UPDATE payment_gateways SET secrets_enc = 'x'"]) await expect(c.query(q)).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });
});

describe('ZaloPay chưa mở trên máy chủ', () => {
  it('Portal không mời kết nối, khách không chọn được', async () => {
    const app = await createTestApp();
    try {
      await resetDb();
      const http = request(app.getHttpServer());
      const s = await enableFeature(await registerShop(http), 'wallet_gateways');
      expect((await http.get('/v1/manage/payments/gateways').set(s.h).expect(200)).body).toEqual({ available: [], sandbox: [], gateways: [] });
      await http.put('/v1/manage/payments/gateways/zalopay').set(s.h).send({ ...KEYS, password: s.password }).expect(404);
    } finally {
      await app.close();
    }
  });
});
