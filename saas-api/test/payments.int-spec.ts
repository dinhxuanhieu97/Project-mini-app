import { setMerchantStatus } from './helpers';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BankTransaction, ManageOrder, OrderReceipt } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { TEST_DB_ADMIN_URL, addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop, publishDraft } from './helpers';

// Số tài khoản giả, chỉ dùng trong test.
const ACCOUNT = '0000011111';

describe('Chuyển khoản tự đối soát', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let txn = 1000;

  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  async function openShop() {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    return s;
  }
  const save = (s: Shop, patch: object = {}) =>
    http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: ACCOUNT, accountName: 'SHOP THU', password: s.password, ...patch });
  async function bankShop() {
    const s = await openShop();
    const key: string = (await save(s).expect(200)).body.webhookKey;
    return { ...s, key };
  }
  async function order(s: Shop, price: number, paymentMethod = 'bank') {
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price } }).expect(201)).body;
    const clientRef = randomUUID();
    const res = await http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef, items: [{ productId: p.id, quantity: 1 }], customer: { name: 'An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: price, paymentMethod });
    return { clientRef, res };
  }
  const hook = (s: Shop, key: string, patch: object) =>
    http
      .post('/v1/public/webhooks/sepay')
      .query({ merchantId: s.merchantId })
      .set('authorization', `Apikey ${key}`)
      .send({ id: ++txn, gateway: 'MBBank', transactionDate: '2026-01-05 10:00:00', accountNumber: ACCOUNT, content: '', transferType: 'in', transferAmount: 1000, ...patch });
  const receipt = async (s: Shop, ref: string) => (await http.get(`/v1/public/orders/${ref}`).query({ merchantId: s.merchantId }).expect(200)).body;
  const transactions = async (s: Shop) => (await http.get('/v1/manage/payments/transactions').set(s.h).expect(200)).body.items;

  it('A2: tạm ngưng giữa lúc thanh toán vẫn ghi tiền đơn đang chờ', async () => {
    const s = await bankShop();
    const o = await order(s, 100000);
    await setMerchantStatus(s.merchantId, 'suspended');
    await hook(s, s.key, {content:o.res.body.transfer.content,transferAmount:100000}).expect(200);
    await setMerchantStatus(s.merchantId, 'active');
    expect(await receipt(s, o.clientRef)).toMatchObject({paymentStatus:'paid', paidAmount:100000});
  });

  it('chỉ mời chuyển khoản khi shop đã cài tài khoản; khóa webhook chỉ trả một lần', async () => {
    const s = await openShop();
    const options = () => http.get('/v1/public/payment-options').query({ merchantId: s.merchantId }).expect(200);
    expect((await options()).body).toEqual({ bankTransfer: false, gateways: [] });
    expect((await order(s, 1000)).res.body.code).toBe('PAYMENT_UNAVAILABLE');
    const first = (await save(s).expect(200)).body;
    expect(first.webhookKey).toHaveLength(32);
    expect(first.webhookUrl).toContain(`merchantId=${s.merchantId}`);
    expect((await save(s, { accountName: 'SHOP MOI' }).expect(200)).body.webhookKey).toBeUndefined();
    const read = await http.get('/v1/manage/payments/account').set(s.h).expect(200);
    expect(JSON.stringify(read.body)).not.toContain(first.webhookKey);
    expect((await options()).body).toEqual({ bankTransfer: true, gateways: [] });
  });

  it('đổi tài khoản nhận tiền cần đúng mật khẩu và vai trò chủ shop', async () => {
    const s = await openShop();
    // Trình quản lý mật khẩu của trình duyệt từng điền email vào tên chủ tài khoản (S399).
    const email = (await save(s, { accountName: 'chu-shop@example.com' }).expect(400)).body;
    expect(email.issues).toEqual([{ path: ['accountName'], message: 'Nhập tên trên tài khoản ngân hàng, không phải email' }]);
    expect((await save(s, { password: 'sai-mat-khau' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
    const other = await registerShop(http);
    await addMember(s.merchantId, other.userId, 'ADMIN');
    const asAdmin = { ...other.h, 'x-merchant-id': s.merchantId };
    await http.put('/v1/manage/payments/account').set(asAdmin).send({ bankCode: 'MBBank', accountNumber: ACCOUNT, accountName: 'X', password: other.password }).expect(403);
    await http.get('/v1/manage/payments/account').set(asAdmin).expect(200);
  });

  it('tiền về đúng mã thì đơn tự "Đã thanh toán"; gửi lặp không cộng hai lần', async () => {
    const s = await bankShop();
    const o = await order(s, 100000);
    const placed = o.res.body;
    expect(OrderReceipt.strict().safeParse(placed).success).toBe(true);
    expect(placed).toMatchObject({ paymentMethod: 'bank', paymentStatus: 'unpaid', transfer: { amount: 100000, content: placed.code.replace('-', ''), accountNumber: ACCOUNT } });

    const part = { id: 7, content: `abc ${placed.transfer.content.toLowerCase()} xyz`, transferAmount: 40000 };
    expect((await hook(s, s.key, part).expect(200)).body).toEqual({ success: true });
    await hook(s, s.key, part).expect(200);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'partial', paidAmount: 40000, transfer: { amount: 60000 } });

    await hook(s, s.key, { content: placed.transfer.content, transferAmount: 70000 }).expect(200);
    const done = await receipt(s, o.clientRef);
    expect(done).toMatchObject({ paymentStatus: 'paid', paidAmount: 100000, status: 'new' });
    expect(done.transfer).toBeUndefined();
    const list = await transactions(s);
    expect(list.map((t: any) => [t.amount, t.review])).toEqual([[70000, 'OVERPAID'], [40000, undefined]]);
    expect(list.every((t: any) => BankTransaction.safeParse(t).success && t.orderCode === placed.code)).toBe(true);
    const manage = (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items[0];
    expect(ManageOrder.safeParse(manage).success).toBe(true);
    expect(manage.paymentStatus).toBe('paid');
  });

  it('khoản không khớp được ghi lại để kiểm tra, tiền ra bị bỏ qua', async () => {
    const s = await bankShop();
    const o = await order(s, 5000);
    const content = o.res.body.transfer.content;
    await hook(s, s.key, { content: 'chuyen tien' }).expect(200);
    await hook(s, s.key, { content, accountNumber: '0000022222' }).expect(200);
    await hook(s, s.key, { content, transferType: 'out' }).expect(200);
    const id = (await http.get('/v1/manage/orders').set(s.h)).body.items[0].id;
    await http.put(`/v1/manage/orders/${id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
    await hook(s, s.key, { content }).expect(200);
    expect((await transactions(s)).map((t: any) => t.review)).toEqual(['ORDER_CLOSED', 'OTHER_ACCOUNT', 'UNMATCHED']);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
  });

  it('đơn trả khi nhận mà khách chuyển khoản đúng mã thì vẫn ghi nhận, để shop không thu lần hai', async () => {
    const s = await bankShop();
    const o = await order(s, 5000, 'cod');
    const content = o.res.body.code.replace('-', '');
    expect(o.res.body.transfer).toBeUndefined();
    await hook(s, s.key, { content, transferAmount: 2000 }).expect(200);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentMethod: 'cod', paymentStatus: 'partial', paidAmount: 2000 });
    await hook(s, s.key, { content, transferAmount: 3000 }).expect(200);
    expect(await receipt(s, o.clientRef)).toMatchObject({ paymentMethod: 'cod', paymentStatus: 'paid', paidAmount: 5000, status: 'new' });
    expect((await transactions(s)).map((t: any) => [t.orderCode, t.review])).toEqual([[o.res.body.code, undefined], [o.res.body.code, undefined]]);
  });

  describe('shop đổi tài khoản nhận tiền', () => {
    const SECOND = '0000033333';
    const THIRD = '0000044444';

    it('đơn đặt trước lúc đổi: QR mở lại theo tài khoản mới, tiền vào tài khoản nào cũng được ghi nhận', async () => {
      const s = await bankShop();
      const o = await order(s, 5000);
      const content = o.res.body.transfer.content;
      await save(s, { accountNumber: SECOND }).expect(200);
      const second = await order(s, 7000);
      await save(s, { accountNumber: THIRD }).expect(200);
      expect((await receipt(s, o.clientRef)).transfer.accountNumber).toBe(THIRD);

      await hook(s, s.key, { content, transferAmount: 2000 }).expect(200);
      await hook(s, s.key, { content, transferAmount: 3000, accountNumber: THIRD }).expect(200);
      await hook(s, s.key, { content: second.res.body.transfer.content, transferAmount: 7000, accountNumber: SECOND }).expect(200);
      expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
      expect(await receipt(s, second.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 7000 });
      expect((await transactions(s)).map((t: any) => t.review)).toEqual([undefined, undefined, undefined]);
    });

    it('đơn đặt sau lúc đổi, hoặc nội dung không có mã đơn, vào tài khoản cũ thì cần kiểm tra', async () => {
      const s = await bankShop();
      await save(s, { accountNumber: SECOND }).expect(200);
      const o = await order(s, 5000);
      await hook(s, s.key, { content: o.res.body.transfer.content, transferAmount: 5000 }).expect(200);
      await hook(s, s.key, { content: 'tien nha', transferAmount: 5000 }).expect(200);
      expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
      expect((await transactions(s)).map((t: any) => [t.orderCode, t.review])).toEqual([[undefined, 'OTHER_ACCOUNT'], [undefined, 'OTHER_ACCOUNT']]);
    });

    it('đổi đi rồi đổi lại, hoặc chỉ sửa tên, không làm mất tiền của đơn nào', async () => {
      const s = await bankShop();
      await save(s, { accountNumber: SECOND }).expect(200);
      const o = await order(s, 5000);
      await save(s).expect(200);
      await save(s, { accountName: 'SHOP MOI' }).expect(200);
      await hook(s, s.key, { content: o.res.body.transfer.content, transferAmount: 1000, accountNumber: SECOND }).expect(200);
      await hook(s, s.key, { content: o.res.body.transfer.content, transferAmount: 4000 }).expect(200);
      expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
    });

    it('đặt đơn đúng lúc shop đổi: tài khoản khách vừa thấy luôn nhận được tiền', async () => {
      const s = await bankShop();
      for (const accountNumber of [SECOND, THIRD, ACCOUNT, SECOND]) {
        const [o] = await Promise.all([order(s, 1000), save(s, { accountNumber }).expect(200)]);
        const t = o.res.body.transfer;
        await hook(s, s.key, { content: t.content, transferAmount: 1000, accountNumber: t.accountNumber }).expect(200);
        expect((await receipt(s, o.clientRef)).paymentStatus).toBe('paid');
      }
    });

    it('shop quay lại tài khoản cũ khi đơn còn mở: khách mở lại thấy QR đó, nên tiền vào đó được ghi nhận dù shop lại đổi tiếp', async () => {
      const s = await bankShop();
      await save(s, { accountNumber: SECOND }).expect(200);
      const o = await order(s, 5000);
      expect(o.res.body.transfer.accountNumber).toBe(SECOND);
      await save(s).expect(200);
      const seen = (await receipt(s, o.clientRef)).transfer;
      expect(seen.accountNumber).toBe(ACCOUNT);
      await save(s, { accountNumber: THIRD }).expect(200);
      await hook(s, s.key, { content: seen.content, transferAmount: 5000, accountNumber: seen.accountNumber }).expect(200);
      expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
    });

    describe('đặt đơn và đổi tài khoản chen nhau', () => {
      let gate: Client;
      beforeEach(async () => {
        gate = new Client({ connectionString: TEST_DB_ADMIN_URL });
        await gate.connect();
        await gate.query('BEGIN');
      });
      afterEach(async () => gate.end());
      /** Chờ đến khi có đúng `n` kết nối đang đợi khóa trong DB test. */
      async function waiting(n: number) {
        for (let i = 0; i < 400; i++) {
          const r = await gate.query("SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE NOT granted AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())");
          if (r.rows[0].n === n) return;
          await new Promise((done) => setTimeout(done, 10));
        }
        throw new Error(`Không thấy ${n} kết nối đợi khóa`);
      }

      it('đổi xong trước khi đơn giữ khóa: đơn nhận QR mới, tiền vào tài khoản cũ cần kiểm tra', async () => {
        const s = await bankShop();
        await gate.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`order:${s.merchantId}:0912345678`]);
        const placing = order(s, 5000);
        await waiting(1);
        await save(s, { accountNumber: SECOND }).expect(200);
        await gate.query('COMMIT');
        const o = await placing;
        const { content, accountNumber } = o.res.body.transfer;
        expect(accountNumber).toBe(SECOND);
        await hook(s, s.key, { content, transferAmount: 5000 }).expect(200);
        expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
        expect((await transactions(s)).map((t: any) => t.review)).toEqual(['OTHER_ACCOUNT']);
      });

      it('đơn giữ khóa trước: việc đổi phải chờ, tiền vào tài khoản khách vừa thấy được ghi nhận', async () => {
        const s = await bankShop();
        await gate.query('LOCK TABLE order_items IN SHARE MODE');
        const placing = order(s, 5000);
        await waiting(1);
        const saving = save(s, { accountNumber: SECOND }).then((r) => r);
        await waiting(2);
        await gate.query('COMMIT');
        const o = await placing;
        expect((await saving).status).toBe(200);
        const { content, accountNumber } = o.res.body.transfer;
        expect(accountNumber).toBe(ACCOUNT);
        await hook(s, s.key, { content, transferAmount: 5000 }).expect(200);
        expect(await receipt(s, o.clientRef)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
      });
    });

    it('chéo tenant: tài khoản cũ của shop này không có tác dụng ở shop kia', async () => {
      const a = await bankShop();
      const b = await openShop();
      const bKey = (await save(b, { accountNumber: SECOND }).expect(200)).body.webhookKey;
      const o = await order(b, 5000);
      await save(a, { accountNumber: THIRD }).expect(200);
      await hook(b, bKey, { content: o.res.body.transfer.content, transferAmount: 5000 }).expect(200);
      expect((await transactions(b)).map((t: any) => t.review)).toEqual(['OTHER_ACCOUNT']);
      const c = await appRoleClient();
      try {
        expect((await c.query('SELECT * FROM payment_account_history')).rows).toEqual([]);
        await c.query(`SELECT set_config('app.merchant_id', $1, false)`, [b.merchantId]);
        expect((await c.query('SELECT * FROM payment_account_history')).rows).toEqual([]);
        await expect(c.query('DELETE FROM payment_account_history')).rejects.toThrow(/permission denied/);
      } finally {
        await c.end();
      }
    });
  });

  it('webhook sai khóa bị từ chối; đổi khóa thì khóa cũ hết tác dụng', async () => {
    const s = await bankShop();
    await hook(s, 'khoa-sai', {}).expect(401);
    const next = (await http.post('/v1/manage/payments/account/webhook-key').set(s.h).send({ password: s.password }).expect(200)).body.webhookKey;
    await hook(s, s.key, {}).expect(401);
    await hook(s, next, {}).expect(200);
    await hook(s, next, { transferAmount: -1 }).expect(400);
  });

  it('chéo tenant: khóa và tiền của shop này không chạm được shop kia', async () => {
    const a = await bankShop();
    const b = await bankShop();
    const o = await order(a, 9000);
    const content = o.res.body.transfer.content;
    await hook(a, b.key, { content, transferAmount: 9000 }).expect(401);
    // Shop B nhận giao dịch mang mã đơn của A: ghi vào sổ B, đơn A không đổi.
    await hook(b, b.key, { content, transferAmount: 9000 }).expect(200);
    expect(await receipt(a, o.clientRef)).toMatchObject({ paymentStatus: 'unpaid' });
    expect(await transactions(a)).toEqual([]);
    expect((await transactions(b)).map((t: any) => t.review)).toEqual(['UNMATCHED']);
    await http.get('/v1/manage/payments/account').set({ ...a.h, 'x-merchant-id': b.merchantId }).expect(403);
  });

  it('quyền DB: không sửa được số tiền hay xóa giao dịch', async () => {
    const c = await appRoleClient();
    try {
      await expect(c.query('UPDATE bank_transactions SET amount = 1')).rejects.toThrow(/permission denied/);
      await expect(c.query('DELETE FROM bank_transactions')).rejects.toThrow(/permission denied/);
      expect((await c.query('SELECT * FROM payment_accounts')).rows).toEqual([]);
    } finally {
      await c.end();
    }
  });
});
