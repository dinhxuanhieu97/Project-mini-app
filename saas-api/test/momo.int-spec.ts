import { disableFeature, enableFeature } from './feature-fixture';
import { setMerchantStatus } from './helpers';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BankTransaction, GatewayPayment, OrderReceipt } from '@saas/schema';
import { createHmac, randomUUID } from 'node:crypto';
import { GatewaysService } from '../src/payments/gateways.service';
import { TestClock, createTestApp, publishDraft, registerShop, resetDb, type Shop } from './helpers';

// Khóa giả, chỉ dùng trong test.
const KEYS = { partnerCode: 'MOMOTEST', accessKey: 'access-test-1', secretKey: 'secret-test-aaaaaaaa' };
const ZALO = { appId: '2554', key1: 'test-key-1-aaaaaaaa', key2: 'test-key-2-bbbbbbbb' };
const mac = (text: string, key = KEYS.secretKey) => createHmac('sha256', key).update(text).digest('hex');
/** Ký theo thứ tự chữ cái của các trường, như tài liệu MoMo. */
const sign = (fields: Record<string, unknown>, key?: string) =>
  mac(Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('&'), key);

/** MoMo giả: kiểm chữ ký như thật, nhớ đơn đã tạo. */
class FakeMoMo {
  orders = new Map<string, { amount: number; info: string; result: number; transId: number }>();
  creates: any[] = [];
  private requestIds = new Set<string>();
  mode: 'ok' | 'down' | 'noQr' | 'badAmount' = 'ok';
  private nextId = 4088878001;

  fetch = (async (url: string, init: RequestInit) => {
    const path = String(url).split('/').at(-1)!;
    if (this.mode === 'down') throw new Error('mất mạng');
    const reply = this.reply(path, JSON.parse(String(init.body)));
    return new Response(JSON.stringify(reply), { status: [11, 22, 42].includes(reply.resultCode) ? 400 : 200 });
  }) as unknown as typeof fetch;

  private reply(path: string, { signature, lang: _l, ...b }: any): any {
    if (b.partnerCode !== KEYS.partnerCode || signature !== sign({ ...b, accessKey: KEYS.accessKey })) return { resultCode: 11, message: 'Access denied' };
    if (this.requestIds.has(b.requestId)) return { resultCode: 40 };
    this.requestIds.add(b.requestId);
    if (path === 'create') {
      this.creates.push(b);
      if (this.mode === 'badAmount') return { resultCode: 22 };
      this.orders.set(b.orderId, { amount: b.amount, info: b.orderInfo, result: 1000, transId: this.nextId++ });
      return { resultCode: 0, payUrl: 'https://momo.test/pay', ...(this.mode === 'noQr' ? {} : { qrCodeUrl: `QR:${b.orderId}` }) };
    }
    const o = this.orders.get(b.orderId);
    return o ? { resultCode: o.result, amount: o.amount, transId: o.result === 0 ? o.transId : 0, responseTime: Date.now() - 1000 } : { resultCode: 42 };
  }

  /** Khoản kết thúc; trả về lời báo MoMo sẽ gửi. */
  finish(ref: string, resultCode = 0, patch: object = {}) {
    const o = this.orders.get(ref)!;
    o.result = resultCode;
    const b = { partnerCode: KEYS.partnerCode, orderId: ref, requestId: ref, amount: o.amount, orderInfo: o.info, orderType: 'momo_wallet', transId: o.transId, resultCode, message: 'Thành công.', payType: 'qr', responseTime: Date.now() - 1000, extraData: '', ...patch };
    return { ...b, signature: sign({ ...b, accessKey: KEYS.accessKey }) };
  }
}

describe('Trả qua MoMo', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let momo: FakeMoMo;
  let clock: TestClock;

  beforeAll(async () => {
    clock = new TestClock();
    const zaloOk = async () => new Response(JSON.stringify({ return_code: 2, sub_return_code: -101 }));
    app = await createTestApp({
      orders: { perIp: 1000, perPhonePerHour: 100 },
      gateways: { zalopay: 'production', momo: 'sandbox', perIp: 1000, now: () => clock.now(), fetch: ((u: string, i: RequestInit) => (String(u).includes('momo.vn') ? momo.fetch(u, i) : zaloOk())) as typeof fetch },
    });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    momo = new FakeMoMo();
    await resetDb();
  });

  const connect = (s: Shop, patch: object = {}) => http.put('/v1/manage/payments/gateways/momo').set(s.h).send({ ...KEYS, password: s.password, ...patch });
  async function momoShop() {
    const s = await enableFeature(await registerShop(http), 'wallet_gateways');
    await publishDraft(http, s.appId, s.h);
    await connect(s).expect(200);
    return s;
  }
  async function order(s: Shop, price: number) {
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price } }).expect(201)).body;
    const ref = randomUUID();
    const res = await http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: ref, items: [{ productId: p.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: price, paymentMethod: 'momo' })
      .expect(201);
    expect(OrderReceipt.strict().safeParse(res.body).success).toBe(true);
    return { ref, code: res.body.code as string };
  }
  const pay = (s: Shop, ref: string) => http.post(`/v1/public/orders/${ref}/payments`).query({ merchantId: s.merchantId });
  const code = async (s: Shop, ref: string) => (await pay(s, ref).expect(200)).body.qrContent.slice(3) as string;
  const ipn = (s: Shop, body: object) => http.post('/v1/public/webhooks/momo').query({ merchantId: s.merchantId }).send(body);
  const receipt = async (s: Shop, ref: string) => (await http.get(`/v1/public/orders/${ref}`).query({ merchantId: s.merchantId }).expect(200)).body;
  const transactions = async (s: Shop) => (await http.get('/v1/manage/payments/transactions').set(s.h).expect(200)).body.items;
  const gateways = async (s: Shop) => (await http.get('/v1/manage/payments/gateways').set(s.h).expect(200)).body;
  const sweep = () => app.get(GatewaysService).checkDue();

  it('Tắt cổng giữa lúc thanh toán vẫn ghi tiền đơn đang chờ', async () => {
    const s = await momoShop();
    const o = await order(s, 100000);
    const body = momo.finish(await code(s,o.ref));
    const second = await order(s, 100000);
    await disableFeature(s,'wallet_gateways');
    await pay(s,o.ref).expect(200);
    for (const r of [connect(s),pay(s,second.ref)])
      expect((await r.expect(403)).body.code).toBe('FEATURE_DISABLED');
    await ipn(s, body).expect(204);
    expect(await receipt(s, o.ref)).toMatchObject({paymentStatus:'paid', paidAmount:100000});
    await http.delete('/v1/manage/payments/gateways/momo').set(s.h).send({password:s.password}).expect(200);
  });

  it('A2: tạm ngưng giữa lúc thanh toán vẫn ghi tiền đơn đang chờ', async () => {
    const s = await momoShop();
    const o = await order(s, 100000);
    const body = momo.finish(await code(s,o.ref));
    await setMerchantStatus(s.merchantId, 'suspended');
    await ipn(s, body).expect(204);
    await setMerchantStatus(s.merchantId, 'active');
    expect(await receipt(s, o.ref)).toMatchObject({paymentStatus:'paid', paidAmount:100000});
  });

  it('nối cùng lúc với ZaloPay; chỉ cổng đang chạy thử bị gắn nhãn thử; khóa không trả lại', async () => {
    const s = await momoShop();
    await http.put('/v1/manage/payments/gateways/zalopay').set(s.h).send({ ...ZALO, password: s.password }).expect(200);
    const g = await gateways(s);
    expect(g).toMatchObject({ available: ['zalopay', 'momo'], sandbox: ['momo'] });
    expect(g.gateways.map((x: any) => [x.provider, x.publicId]).sort()).toEqual([['momo', 'MOMOTEST'], ['zalopay', '2554']]);
    expect(JSON.stringify(g)).not.toMatch(/access-test|secret-test/);
    expect((await http.get('/v1/public/payment-options').query({ merchantId: s.merchantId }).expect(200)).body.gateways).toEqual(['zalopay', 'momo']);
    // Ngừng MoMo không đụng tới ZaloPay.
    const off = await http.delete('/v1/manage/payments/gateways/momo').set(s.h).send({ password: s.password }).expect(200);
    expect(off.body.gateways.map((x: any) => x.provider)).toEqual(['zalopay']);
  });

  it('sai một trong ba thông tin, thiếu trường hay mất mạng thì không lưu', async () => {
    const s = await enableFeature(await registerShop(http), 'wallet_gateways');
    for (const patch of [{ partnerCode: 'KHAC' }, { accessKey: 'access-khac' }, { secretKey: 'secret-khac-1' }]) expect((await connect(s, patch).expect(400)).body.code).toBe('GATEWAY_REJECTED');
    expect((await connect(s, { secretKey: KEYS.accessKey }).expect(400)).body.issues[0].path).toEqual(['secretKey']);
    expect((await connect(s, { partnerCode: 'có dấu' }).expect(400)).body.issues[0].path).toEqual(['partnerCode']);
    momo.mode = 'down';
    expect((await connect(s).expect(502)).body.message).toContain('MoMo');
    expect((await gateways(s)).gateways).toEqual([]);
  });

  it('trả xong thì đơn tự "Đã thanh toán"; báo lặp và báo cùng lúc không cộng hai lần; không gửi thông tin khách', async () => {
    const s = await momoShop();
    const o = await order(s, 100000);
    const first = (await pay(s, o.ref).expect(200)).body;
    expect(GatewayPayment.strict().safeParse(first).success).toBe(true);
    expect(first).toMatchObject({ provider: 'momo', amount: 100000 });
    expect(await code(s, o.ref)).toBe(first.qrContent.slice(3));
    expect(momo.creates).toHaveLength(1);
    expect(momo.creates[0].ipnUrl).toContain(`/v1/public/webhooks/momo?merchantId=${s.merchantId}`);
    for (const personal of ['Nguyễn An', '0912345678', 'Lê Lợi']) expect(JSON.stringify(momo.creates[0])).not.toContain(personal);

    const body = momo.finish(first.qrContent.slice(3));
    clock.advance(61_000);
    const sent = await Promise.all([ipn(s, body), ipn(s, body), sweep().then(() => ipn(s, body))]);
    expect(sent.map((r) => [r.status, r.text])).toEqual([[204, ''], [204, ''], [204, '']]);
    expect(await receipt(s, o.ref)).toMatchObject({ paymentStatus: 'paid', paidAmount: 100000 });
    const list = await transactions(s);
    expect(list).toHaveLength(1);
    expect(BankTransaction.strict().safeParse(list[0]).success).toBe(true);
    expect(list[0]).toMatchObject({ source: 'momo', orderCode: o.code, accountNumber: 'MOMOTEST' });
  });

  it('lời báo giả: sai chữ ký, sửa số tiền, mã lạ, nhầm shop, gửi sang đường của ZaloPay', async () => {
    const s = await momoShop();
    const other = await momoShop();
    const o = await order(s, 5000);
    const ref = await code(s, o.ref);
    const body = momo.finish(ref);
    for (const bad of [{ ...body, signature: 'x' }, { ...body, amount: 9000 }, { ...body, orderId: 'KHAC' }, { ...body, partnerCode: 'KHAC' }, {}]) await ipn(s, bad).expect(401);
    await ipn(other, body).expect(401);
    expect((await http.post('/v1/public/webhooks/zalopay').query({ merchantId: s.merchantId }).send(body).expect(200)).body.return_code).toBe(-1);
    expect(await receipt(s, o.ref)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
  });

  it('lời báo thất bại không đổi đơn; báo thất bại tới sau báo thành công không hạ đơn đã trả', async () => {
    const s = await momoShop();
    const o = await order(s, 5000);
    const ref = await code(s, o.ref);
    for (const c of [1000, 1006, 9000]) await ipn(s, momo.finish(ref, c)).expect(204);
    expect((await receipt(s, o.ref)).paymentStatus).toBe('unpaid');
    await ipn(s, momo.finish(ref)).expect(204);
    await ipn(s, momo.finish(ref, 1005)).expect(204);
    expect(await receipt(s, o.ref)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
  });

  it('không có lời báo thì tự hỏi lại; quá giờ mà MoMo còn báo đang chờ thì vẫn hỏi tiếp', async () => {
    const s = await momoShop();
    const o = await order(s, 5000);
    const ref = await code(s, o.ref);
    clock.advance(20 * 60_000);
    expect(await sweep()).toBe(1);
    momo.finish(ref);
    clock.advance(6 * 60_000);
    expect(await sweep()).toBe(1);
    expect((await receipt(s, o.ref)).paymentStatus).toBe('paid');

    const late = await order(s, 6000);
    momo.finish(await code(s, late.ref), 1005);
    clock.advance(20 * 60_000);
    expect(await sweep()).toBe(1);
    clock.advance(60 * 60_000);
    expect(await sweep()).toBe(0);
  });

  it('số tiền lệch thì cộng đúng số nhận và báo chủ shop', async () => {
    const s = await momoShop();
    const o = await order(s, 9000);
    await ipn(s, momo.finish(await code(s, o.ref), 0, { amount: 4000 })).expect(204);
    expect(await receipt(s, o.ref)).toMatchObject({ paymentStatus: 'partial', paidAmount: 4000 });
    const [t] = await transactions(s);
    expect(t).toMatchObject({ source: 'momo', amount: 4000, review: 'AMOUNT_MISMATCH', needsCheck: true });
    // Chung chỗ "Cần kiểm tra" với chuyển khoản (BR-084).
    await http.post(`/v1/manage/payments/transactions/${t.id}/dismiss`).set(s.h).send({}).expect(204);
    expect((await transactions(s))[0]).toMatchObject({ needsCheck: false, handled: { kind: 'DISMISS' } });
  });

  it('chưa được cấp quyền mã QR thì Portal nhắc chủ shop; số tiền MoMo không nhận thì khách được báo rõ', async () => {
    const s = await momoShop();
    const o = await order(s, 5000);
    momo.mode = 'noQr';
    expect((await pay(s, o.ref).expect(502)).body.code).toBe('GATEWAY_ERROR');
    expect((await gateways(s)).gateways[0].rejected).toBe(true);
    momo.mode = 'badAmount';
    const r = await pay(s, o.ref).expect(409);
    expect(r.body).toMatchObject({ code: 'PAYMENT_UNAVAILABLE', message: expect.stringContaining('MoMo không nhận số tiền') });
    momo.mode = 'ok';
    await pay(s, o.ref).expect(200);
    expect((await gateways(s)).gateways[0].rejected).toBe(false);
  });

  it('trang quay về không khẳng định đã trả tiền', async () => {
    const r = await http.get('/v1/public/payments/return?resultCode=0').expect(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.text).toContain('quay lại Zalo');
    expect(r.text).not.toMatch(/thành công|Đã thanh toán/i);
  });
});
