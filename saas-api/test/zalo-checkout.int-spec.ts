import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ManageOrder, OrderReceipt, ZaloCheckoutTicket } from '@saas/schema';
import { createHmac, randomUUID } from 'node:crypto';
import { saveCheckoutKey } from '../scripts/zalo-checkout-key';
import { ZaloCheckoutService } from '../src/payments/zalo-checkout.service';
import { TEST_DB_ADMIN_URL, TestClock, adminSql, appRoleClient, createTestApp, publishDraft, registerShop, resetDb, setMerchantStatus, type Shop } from './helpers';

// Khóa giả, chỉ dùng trong test.
const KEY = 'test-zalo-private-key-1';
const IDS = { miniAppId: '3078029229150851770', zaloAppId: '3147814458995900336' };
const SECRET = 'test-only-secret-box-key-at-least-32-chars';
const hmac = (text: string, key = KEY) => createHmac('sha256', key).update(text).digest('hex');
const IN_ZALO = { 'user-agent': 'Mozilla/5.0 (iPhone) Zalo iOS/674', origin: 'https://h5.zdn.vn' };

/** Zalo giả: kiểm chữ ký như thật, nhớ đơn khách đã mở. */
class FakeZalo {
  orders = new Map<string, { amount: number; extradata: string }>();
  reports: { orderId: string; resultCode: number }[] = [];
  mode: 'ok' | 'down' | 'no_extradata' | 'reject' = 'ok';
  private next = 700001;

  /** `createOrder` trong SDK. */
  open(t: ZaloCheckoutTicket): string {
    const { mac, ...rest } = t;
    const text = `amount=${rest.amount}&desc=${rest.desc}&extradata=${rest.extradata}&item=${JSON.stringify(rest.item)}&method=${rest.method}`;
    if (mac !== hmac(text)) throw new Error('mac sai');
    const id = String(this.next++);
    this.orders.set(id, { amount: t.amount, extradata: t.extradata });
    return id;
  }

  notice(orderId: string, patch: object = {}, key = KEY) {
    const data = { appId: IDS.miniAppId, orderId, method: 'COD_SANDBOX', ...patch };
    return { data, mac: hmac(`appId=${data.appId}&orderId=${data.orderId}&method=${data.method}`, key) };
  }

  fetch = (async (url: string, init?: RequestInit) => {
    if (this.mode === 'down') throw new Error('mất mạng');
    const u = new URL(url);
    if (u.pathname.endsWith('/get-status')) {
      const id = u.searchParams.get('orderId')!;
      const o = this.orders.get(id);
      if (!o || u.searchParams.get('mac') !== hmac(`appId=${IDS.miniAppId}&orderId=${id}&privateKey=${KEY}`)) return new Response(JSON.stringify({ err: -2203 }));
      return new Response(JSON.stringify({ err: 0, data: { amount: o.amount, method: 'COD_SANDBOX', returnCode: 0, ...(this.mode === 'no_extradata' ? {} : { extradata: encodeURIComponent(o.extradata) }) } }));
    }
    const b = JSON.parse(String(init!.body));
    if (this.mode === 'reject' || b.mac !== hmac(`appId=${b.appId}&orderId=${b.orderId}&resultCode=${b.resultCode}&privateKey=${KEY}`)) return new Response(JSON.stringify({ err: -2101 }));
    this.reports.push({ orderId: b.orderId, resultCode: b.resultCode });
    return new Response(JSON.stringify({ err: 0 }));
  }) as unknown as typeof fetch;
}

describe('Xác nhận đơn qua Zalo Checkout', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let zalo: FakeZalo;
  let clock: TestClock;

  const start = (zaloCheckout: 'sandbox' | 'production' | null) =>
    createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100 }, gateways: { zaloCheckout, perIp: 1000, now: () => clock.now(), fetch: ((u: string, i: RequestInit) => zalo.fetch(u, i)) as typeof fetch } });
  const seedKey = () => saveCheckoutKey(TEST_DB_ADMIN_URL, SECRET, IDS, KEY);

  beforeAll(async () => {
    clock = new TestClock();
    app = await start('sandbox');
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    zalo = new FakeZalo();
    await resetDb();
    await seedKey();
    (app.get(ZaloCheckoutService) as any).cached = undefined;
  });

  async function openShop(h = http) {
    const s = await registerShop(h);
    await publishDraft(h, s.appId, s.h);
    return s;
  }
  async function place(s: Shop, opts: { price?: number; headers?: Record<string, string>; paymentMethod?: string; h?: typeof http } = {}) {
    const { price = 50000, headers = IN_ZALO, paymentMethod = 'cod', h = http } = opts;
    const p = (await h.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price } }).expect(201)).body;
    const ref = randomUUID();
    const submit = (ref: string) => h.post('/v1/public/orders').set(headers).query({ merchantId: s.merchantId })
      .send({ clientRef: ref, items: [{ productId: p.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: price, paymentMethod });
    return { ref, res: await submit(ref), again: () => submit(randomUUID()) };
  }
  const ticket = (s: Shop, ref: string, headers: Record<string, string> = IN_ZALO) => http.post(`/v1/public/orders/${ref}/zalo-checkout`).set(headers).query({ merchantId: s.merchantId });
  const opened = (s: Shop, ref: string, orderId: unknown) => http.post(`/v1/public/orders/${ref}/zalo-checkout/opened`).set(IN_ZALO).query({ merchantId: s.merchantId }).send({ orderId });
  const notify = async (body: unknown) => (await http.post('/v1/public/webhooks/zalo-checkout/notify').send(body as object).expect(200)).body.returnCode;
  const getReceipt = (s: Shop, ref: string, headers: Record<string, string> = IN_ZALO) =>
    http.get(`/v1/public/orders/${ref}`).set(headers).query({ merchantId: s.merchantId });
  const receipt = async (s: Shop, ref: string, headers: Record<string, string> = IN_ZALO) => (await getReceipt(s, ref, headers).expect(200)).body;
  const managed = async (s: Shop) => (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items[0];
  const setStatus = (s: Shop, id: string, status: string) => http.put(`/v1/manage/orders/${id}/status`).set(s.h).send({ status }).expect(200);
  const run = () => app.get(ZaloCheckoutService).run();
  const rows = async () => (await adminSql('SELECT * FROM zalo_checkouts')).rows;

  async function confirmed(s: Shop, price?: number) {
    const { ref } = await place(s, { price });
    const id = zalo.open((await ticket(s, ref).expect(200)).body);
    await opened(s, ref, id).expect(204);
    expect(await notify(zalo.notice(id))).toBe(1);
    return { ref, zaloId: id, order: await managed(s) };
  }

  it('khách xác nhận: đơn hết nhãn chờ nhưng không thành "Đã thanh toán"; lời báo lặp không đổi gì', async () => {
    const s = await openShop();
    const { ref, res } = await place(s);
    expect(res.status).toBe(201);
    expect(OrderReceipt.strict().safeParse(res.body).success).toBe(true);
    expect(res.body.zaloUnconfirmed).toBe(true);
    expect(ManageOrder.strict().safeParse(await managed(s)).success).toBe(true);
    expect((await managed(s)).zaloUnconfirmed).toBe(true);

    const t = (await ticket(s, ref).expect(200)).body;
    expect(ZaloCheckoutTicket.strict().safeParse(t).success).toBe(true);
    expect(t.amount).toBe(50000);
    for (const secret of ['Nguyễn An', '0912345678', 'Lê Lợi', KEY]) expect(JSON.stringify(t)).not.toContain(secret);

    const id = zalo.open(t);
    await opened(s, ref, id).expect(204);
    // Mới mở màn của Zalo thì chưa phải là đã xác nhận.
    expect((await receipt(s, ref)).zaloUnconfirmed).toBe(true);
    for (let n = 0; n < 2; n++) expect(await notify(zalo.notice(id))).toBe(1);
    const after = await receipt(s, ref);
    expect(after.zaloUnconfirmed).toBeUndefined();
    expect(after).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0, status: 'new' });
    expect((await managed(s)).zaloUnconfirmed).toBeUndefined();
    expect((await adminSql('SELECT 1 FROM zalo_notices')).rowCount).toBe(0);
    expect((await ticket(s, ref).expect(409)).body.code).toBe('ORDER_CLOSED');
  });

  it('tạm ngưng vẫn xác nhận đơn COD đã đặt, không cộng tiền hay nhận đơn mới', async () => {
    const s = await openShop();
    const { ref, res, again } = await place(s);
    expect(res.status).toBe(201);
    await setMerchantStatus(s.merchantId, 'suspended');
    await again().expect(404);
    await http.get('/v1/public/miniapp-launch').set(IN_ZALO).query({ merchantId: s.merchantId }).expect(404);
    expect(await receipt(s, ref)).toEqual(res.body);
    const id = zalo.open((await ticket(s, ref).expect(200)).body);
    await opened(s, ref, id).expect(204);
    expect(await notify(zalo.notice(id))).toBe(1);
    expect((await rows())[0].confirmed_at).not.toBeNull();
    const after = await receipt(s, ref);
    expect(after).toMatchObject({ code: res.body.code, paymentStatus: 'unpaid', paidAmount: 0, status: 'new' });
    expect(after.zaloUnconfirmed).toBeUndefined();
  });

  it('tạm ngưng chỉ mở biên nhận theo đúng shop và mã của đơn COD thuộc Zalo Checkout', async () => {
    const s = await openShop();
    const other = await openShop();
    const web = { 'user-agent': 'Mozilla/5.0 Zalo', origin: 'https://shop.example' };
    const { ref, res } = await place(s);
    const webOrder = await place(s, { headers: web });
    const zeroOrder = await place(s, { price: 0 });
    expect([res.status, webOrder.res.status, zeroOrder.res.status]).toEqual([201, 201, 201]);
    await setMerchantStatus(s.merchantId, 'suspended');
    await setMerchantStatus(other.merchantId, 'suspended');

    await getReceipt(other, ref).expect(404);
    await getReceipt(s, randomUUID()).expect(404);
    await getReceipt(s, ref, web).expect(404);
    await getReceipt(s, webOrder.ref).expect(404);
    await getReceipt(s, zeroOrder.ref).expect(404);
  });

  it.each(['deleted', 'unpublished'])('chặn xác nhận khi cửa hàng %s', async status => {
    const s = await openShop();
    const { ref } = await place(s);
    const id = zalo.open((await ticket(s, ref).expect(200)).body);
    if (status === 'deleted') await adminSql("UPDATE merchants SET status='deleted', deleted_at=now() WHERE id=$1", [s.merchantId]);
    else await adminSql('UPDATE apps SET published_release_id=NULL WHERE id=$1', [s.appId]);
    await getReceipt(s, ref).expect(404);
    await ticket(s, ref).expect(404);
    await opened(s, ref, id).expect(404);
  });

  it('chỉ đơn trả khi nhận đặt trong Zalo mới cần xác nhận', async () => {
    const s = await openShop();
    const web = { 'user-agent': 'Mozilla/5.0 Chrome/131', origin: 'https://shop.example' };
    const a = await place(s, { headers: web });
    expect(a.res.body.zaloUnconfirmed).toBeUndefined();
    expect((await ticket(s, a.ref).expect(409)).body.code).toBe('PAYMENT_UNAVAILABLE');
    expect((await place(s, { price: 0 })).res.body.zaloUnconfirmed).toBeUndefined();
    expect(await rows()).toHaveLength(0);
    // Đơn đặt trong Zalo mà mở ở nơi khác: không hiện nút khách không bấm được, shop vẫn thấy nhãn.
    const b = await place(s);
    expect((await receipt(s, b.ref, web)).zaloUnconfirmed).toBeUndefined();
    await ticket(s, b.ref, web).expect(409);
    expect((await managed(s)).zaloUnconfirmed).toBe(true);
    // Shop đã giao thì không nhắc nữa.
    const { id } = await managed(s);
    await setStatus(s, id, 'confirmed');
    expect((await managed(s)).zaloUnconfirmed).toBe(true);
    await setStatus(s, id, 'shipping');
    expect((await managed(s)).zaloUnconfirmed).toBeUndefined();
    expect((await ticket(s, b.ref).expect(409)).body.code).toBe('ORDER_CLOSED');
  });

  it('khách đóng rồi mở lại: vẫn một đơn, lần mở sau xác nhận được', async () => {
    const s = await openShop();
    const { ref } = await place(s);
    await opened(s, ref, zalo.open((await ticket(s, ref)).body)).expect(204);
    const second = zalo.open((await ticket(s, ref).expect(200)).body);
    await opened(s, ref, second).expect(204);
    expect(await notify(zalo.notice(second))).toBe(1);
    expect((await receipt(s, ref)).zaloUnconfirmed).toBeUndefined();
    expect((await http.get('/v1/manage/orders').set(s.h)).body.total).toBe(1);
  });

  it('lời báo tới mà Mini App chưa kịp báo mã: tác vụ nền tự khớp nhờ extradata', async () => {
    const s = await openShop();
    const { ref } = await place(s);
    const id = zalo.open((await ticket(s, ref)).body);
    expect(await notify(zalo.notice(id))).toBe(1);
    expect((await receipt(s, ref)).zaloUnconfirmed).toBe(true);
    zalo.mode = 'down';
    await run();
    expect((await receipt(s, ref)).zaloUnconfirmed).toBe(true);
    zalo.mode = 'ok';
    clock.advance(31_000);
    await run();
    expect((await receipt(s, ref)).zaloUnconfirmed).toBeUndefined();
  });

  it('Zalo không trả extradata: lời báo tới trước vẫn khớp khi Mini App báo mã', async () => {
    zalo.mode = 'no_extradata';
    const s = await openShop();
    const { ref } = await place(s);
    const id = zalo.open((await ticket(s, ref)).body);
    expect(await notify(zalo.notice(id))).toBe(1);
    await run();
    expect((await receipt(s, ref)).zaloUnconfirmed).toBe(true);
    await opened(s, ref, id).expect(204);
    expect((await receipt(s, ref)).zaloUnconfirmed).toBeUndefined();
  });

  it('lời báo giả, sai app hay cách trả khác: từ chối, không ghi gì', async () => {
    const s = await openShop();
    const { ref } = await place(s);
    const id = zalo.open((await ticket(s, ref)).body);
    await opened(s, ref, id).expect(204);
    for (const bad of [{}, { data: null, mac: 'x' }, zalo.notice(id, {}, 'khoa-gia-cua-ke-la'), zalo.notice(id, { appId: '99999' }), zalo.notice(id, { method: 'BANK' }), { ...zalo.notice(id), mac: undefined }]) expect(await notify(bad)).toBe(-1);
    expect((await receipt(s, ref)).zaloUnconfirmed).toBe(true);
    expect((await adminSql('SELECT 1 FROM zalo_notices')).rowCount).toBe(0);
  });

  it('không nhận mã Zalo của đơn khác, shop khác hay sai số tiền', async () => {
    const [a, b] = [await openShop(), await openShop()];
    const [x, y, z] = [await place(a), await place(a), await place(b)];
    const idY = zalo.open((await ticket(a, y.ref)).body);
    const idZ = zalo.open((await ticket(b, z.ref)).body);
    for (const id of [idY, idZ]) await opened(a, x.ref, id).expect(400);
    zalo.mode = 'no_extradata';
    await opened(a, y.ref, idY).expect(204);
    await opened(a, x.ref, idY).expect(400);
    zalo.orders.set('800001', { amount: 1, extradata: '' });
    await opened(a, x.ref, '800001').expect(400);
    await opened(a, x.ref, '999999').expect(502);
    await opened(a, x.ref, 'mã lạ').expect(400);
    await opened(b, x.ref, idZ).expect(404);
    await ticket(b, x.ref).expect(404);
    zalo.mode = 'down';
    await opened(a, x.ref, idY).expect(502);
  });

  describe('báo lại Zalo', () => {
    it('đơn hoàn thành báo 1, đơn hủy báo -1, mỗi đơn một lần', async () => {
      const s = await openShop();
      const a = await confirmed(s);
      await run();
      expect(zalo.reports).toEqual([]);
      await setStatus(s, a.order.id, 'confirmed');
      await setStatus(s, a.order.id, 'done');
      const b = await confirmed(s);
      await setStatus(s, b.order.id, 'cancelled');
      await run();
      clock.advance(24 * 3600_000);
      await run();
      expect(zalo.reports.sort((p, q) => q.resultCode - p.resultCode)).toEqual([{ orderId: a.zaloId, resultCode: 1 }, { orderId: b.zaloId, resultCode: -1 }]);
    });

    it('shop ghi "Đã nhận tiền" thì báo 1; đơn đã có tiền mà hủy thì không báo là thất bại', async () => {
      const s = await openShop();
      const a = await confirmed(s);
      const receive = (id: string) => http.post(`/v1/manage/payments/orders/${id}/received`).set(s.h).send({ amount: 50000 });
      zalo.mode = 'reject';
      expect((await receive(a.order.id)).status).toBeLessThan(300);
      await run();
      await setStatus(s, a.order.id, 'cancelled');
      zalo.mode = 'ok';
      clock.advance(3600_000);
      await run();
      expect(zalo.reports).toEqual([]);
      const b = await confirmed(s);
      await receive(b.order.id);
      await run();
      expect(zalo.reports).toEqual([{ orderId: b.zaloId, resultCode: 1 }]);
    });

    it('Zalo lỗi: đơn của shop vẫn chạy, tự báo lại sau, hết số lần thì thôi', async () => {
      const s = await openShop();
      const a = await confirmed(s);
      zalo.mode = 'down';
      await setStatus(s, a.order.id, 'cancelled');
      await run();
      zalo.mode = 'ok';
      await run();
      expect(zalo.reports).toEqual([]);
      clock.advance(61_000);
      await run();
      expect(zalo.reports).toEqual([{ orderId: a.zaloId, resultCode: -1 }]);

      const b = await confirmed(s);
      zalo.mode = 'reject';
      await setStatus(s, b.order.id, 'cancelled');
      for (let n = 0; n < 15; n++) {
        await run();
        clock.advance(7 * 3600_000);
      }
      expect((await rows()).find((r) => r.zalo_order_id === b.zaloId)).toMatchObject({ report_tries: 12, reported_code: null });
    });

    it('đơn khách chưa xác nhận thì không có gì để báo', async () => {
      const s = await openShop();
      const { ref } = await place(s);
      await opened(s, ref, zalo.open((await ticket(s, ref)).body)).expect(204);
      await setStatus(s, (await managed(s)).id, 'cancelled');
      await run();
      expect(zalo.reports).toEqual([]);
      expect((await receipt(s, ref)).zaloUnconfirmed).toBeUndefined();
      await ticket(s, ref).expect(409);
    });
  });

  it('callback của Zalo: đúng chữ ký thì nhận, không bao giờ cộng tiền', async () => {
    const s = await openShop();
    const a = await confirmed(s);
    const data = { amount: 50000, appId: IDS.miniAppId, method: 'COD', orderId: a.zaloId, resultCode: 1 };
    const send = async (body: object) => (await http.post('/v1/public/webhooks/zalo-checkout/callback').send(body).expect(200)).body.returnCode;
    expect(await send({ data, overallMac: hmac(`amount=50000&appId=${IDS.miniAppId}&method=COD&orderId=${a.zaloId}&resultCode=1`) })).toBe(1);
    expect(await send({ data, overallMac: 'x' })).toBe(-1);
    expect((await receipt(s, a.ref)).paidAmount).toBe(0);
  });

  it('khóa nằm trong DB ở dạng mã hóa; ứng dụng không sửa được khóa, không tự đặt được "đã xác nhận", không thấy đơn shop khác', async () => {
    const [a, b] = [await openShop(), await openShop()];
    await place(a);
    expect(JSON.stringify((await adminSql('SELECT * FROM zalo_apps')).rows)).not.toContain(KEY);
    await expect(saveCheckoutKey(TEST_DB_ADMIN_URL, SECRET, IDS, 'có khoảng trắng')).rejects.toThrow('Chưa lưu');
    await seedKey(); // Nhập lại thì thay khóa cũ, không thêm dòng.
    expect((await adminSql('SELECT 1 FROM zalo_apps')).rowCount).toBe(1);
    const c = await appRoleClient();
    try {
      for (const sql of ["UPDATE zalo_apps SET checkout_key_enc = 'x'", 'DELETE FROM zalo_apps', 'UPDATE zalo_checkouts SET confirmed_at = now()', 'DELETE FROM zalo_checkouts']) await expect(c.query(sql)).rejects.toThrow('permission denied');
      await expect(c.query('SELECT * FROM zalo_notices')).rejects.toThrow('permission denied');
      const seen = async (id: string) => {
        await c.query("SELECT set_config('app.merchant_id', $1, false)", [id]);
        return (await c.query('SELECT * FROM zalo_checkouts')).rowCount;
      };
      expect([await seen(a.merchantId), await seen(b.merchantId)]).toEqual([1, 0]);
    } finally {
      await c.end();
    }
  });

  it('tắt, hoặc bật mà chưa nhập khóa: đặt đơn như trước; bật thật thì trong Zalo không mời chuyển khoản', async () => {
    const s = await openShop();
    await http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: '0123456789', accountName: 'LUNA SPA', password: s.password }).expect(200);
    const bank = async (h: typeof http, headers: Record<string, string>) => (await h.get('/v1/public/payment-options').set(headers).query({ merchantId: s.merchantId }).expect(200)).body.bankTransfer;
    expect(await bank(http, IN_ZALO)).toBe(true);
    for (const env of [null, 'production'] as const) {
      const other = await start(env);
      const h = request(other.getHttpServer());
      try {
        if (env) {
          expect([await bank(h, IN_ZALO), await bank(h, {})]).toEqual([false, true]);
          expect((await place(s, { h, paymentMethod: 'bank' })).res.body.code).toBe('PAYMENT_UNAVAILABLE');
          expect((await place(s, { h, paymentMethod: 'bank', headers: { 'user-agent': 'Chrome' } })).res.status).toBe(201);
        }
        await adminSql('UPDATE zalo_apps SET checkout_key_enc = NULL');
        (other.get(ZaloCheckoutService) as any).cached = undefined;
        const o = await place(s, { h });
        expect([o.res.status, o.res.body.zaloUnconfirmed]).toEqual([201, undefined]);
        expect((await h.post('/v1/public/webhooks/zalo-checkout/notify').send(zalo.notice('1')).expect(200)).body.returnCode).toBe(-1);
        await other.get(ZaloCheckoutService).run();
      } finally {
        await other.close();
      }
    }
  });
});
