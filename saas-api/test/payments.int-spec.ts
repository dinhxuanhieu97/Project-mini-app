import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BankTransaction, ManageOrder, OrderReceipt } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import { addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop } from './helpers';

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
    await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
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

  it('chỉ mời chuyển khoản khi shop đã cài tài khoản; khóa webhook chỉ trả một lần', async () => {
    const s = await openShop();
    const options = () => http.get('/v1/public/payment-options').query({ merchantId: s.merchantId }).expect(200);
    expect((await options()).body).toEqual({ bankTransfer: false });
    expect((await order(s, 1000)).res.body.code).toBe('PAYMENT_UNAVAILABLE');
    const first = (await save(s).expect(200)).body;
    expect(first.webhookKey).toHaveLength(32);
    expect(first.webhookUrl).toContain(`merchantId=${s.merchantId}`);
    expect((await save(s, { accountName: 'SHOP MOI' }).expect(200)).body.webhookKey).toBeUndefined();
    const read = await http.get('/v1/manage/payments/account').set(s.h).expect(200);
    expect(JSON.stringify(read.body)).not.toContain(first.webhookKey);
    expect((await options()).body).toEqual({ bankTransfer: true });
  });

  it('đổi tài khoản nhận tiền cần đúng mật khẩu và vai trò chủ shop', async () => {
    const s = await openShop();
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
