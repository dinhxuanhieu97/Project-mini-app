import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BankTransaction, ManageOrder } from '@saas/schema';
import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AlertsService } from '../src/alerts/alerts.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_PLATFORM_BANK, addMember, adminSql, appRoleClient, createTestApp, platformTransfer, publishDraft, registerShop, resetDb, type Shop } from './helpers';

// Số tài khoản giả, chỉ dùng trong test.
const ACCOUNT = '0000011111';
const VA = 'VQRQ0001abcd';
const NOW = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');

describe('SePay với ngân hàng thật và ghi nhận tay', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let txn = 5000;
  const mailer = new CapturingMailSender();

  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 100 }, mailer });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    mailer.sent.length = 0;
    await resetDb();
  });

  type S = Shop & { key: string };
  const save = (s: Shop, patch: object = {}) =>
    http.put('/v1/manage/payments/account').set(s.h).send({ bankCode: 'MBBank', accountNumber: ACCOUNT, accountName: 'SHOP THU', password: s.password, ...patch });
  async function bankShop(patch: object = {}): Promise<S> {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    return { ...s, key: (await save(s, patch).expect(200)).body.webhookKey };
  }
  async function order(s: Shop, price: number, paymentMethod = 'bank') {
    const p = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price } }).expect(201)).body;
    const res = await http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: randomUUID(), items: [{ productId: p.id, quantity: 1 }], customer: { name: 'An', phone: '0912345678', address: '12 Lê Lợi' }, expectedTotal: price, paymentMethod })
      .expect(201);
    return { ...res.body, id: (await orders(s)).find((o) => o.code === res.body.code)!.id };
  }
  const orders = async (s: Shop): Promise<any[]> => (await http.get('/v1/manage/orders').set(s.h).expect(200)).body.items;
  const find = async (s: Shop, id: string) => (await orders(s)).find((o) => o.id === id);
  const hook = (s: S, patch: object, key = s.key) =>
    http
      .post('/v1/public/webhooks/sepay')
      .query({ merchantId: s.merchantId })
      .set('authorization', `Apikey ${key}`)
      .send({ id: ++txn, gateway: 'MBBank', transactionDate: NOW(), accountNumber: ACCOUNT, content: '', transferType: 'in', transferAmount: 1000, ...patch });
  const list = async (s: Shop, view = '') => (await http.get('/v1/manage/payments/transactions').query({ view }).set(s.h).expect(200)).body as { items: any[]; checkCount: number };
  const count = async (s: Shop) => (await http.get('/v1/manage/payments/summary').set(s.h).expect(200)).body.newCount;
  const status = async (s: Shop) => (await http.get('/v1/manage/payments/account').set(s.h).expect(200)).body.sepay;
  const post = (s: Shop, path: string, body: object = {}) => http.post(`/v1/manage/payments/${path}`).set(s.h).send(body);

  it('S617: chỉ xác nhận khoản làm đơn đủ tiền và giữ kết quả khi gửi lặp', async () => {
    const s = await bankShop();
    const a = await order(s, 5000);
    const b = await order(s, 5000);
    const cancelled = await order(s, 5000);
    await http.put(`/v1/manage/orders/${cancelled.id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
    const send = (id: number, success: boolean, patch: object) =>
      hook(s, { id, content: a.transfer.content, transferAmount: 5000, ...patch }).expect(200, { success });
    for (let i = 0; i < 2; i++) {
      await send(1, false, { transferAmount: 2000 });
      await send(2, true, { transferAmount: 3000 });
      await send(3, false, {});
      await send(4, true, { content: b.transfer.content, transferAmount: 6000 });
      await send(5, false, { content: cancelled.transfer.content });
      await send(6, false, { accountNumber: '99998888' });
      await send(7, false, { transferType: 'out' });
      await send(8, false, { transferAmount: 0 });
      await send(9, false, { content: 'sai ma' });
      await send(10, false, { content: a.code + ' ' + b.code });
    }
    s.key = (await post(s, 'account/webhook-key', { password: s.password }).expect(200)).body.webhookKey;
    await send(2, true, { transferAmount: 3000 });
    const tx = (await list(s)).items.find((t) => t.review === 'UNMATCHED');
    const target = await order(s, 5000);
    await post(s, `transactions/${tx.id}/assign`, { orderCode: target.code }).expect(200);
    await send(9, false, { content: 'sai ma' });
    const assigned = (await list(s)).items.find((t) => t.id === tx.id);
    await post(s, `actions/${assigned.handled.id}/undo`).expect(204);
    await send(9, false, { content: 'sai ma' });
    await post(s, `transactions/${tx.id}/dismiss`).expect(204);
    await send(9, false, { content: 'sai ma' });
    await adminSql('UPDATE bank_transactions SET confirmed = NULL WHERE id = $1', [tx.id]);
    await send(9, true, { content: 'sai ma' });
  });

  it('S617: hai khoản cùng lúc, chỉ khoản đầu được xác nhận', async () => {
    const s = await bankShop();
    const a = await order(s, 5000);
    const send = (id: number) => hook(s, { id, content: a.transfer.content, transferAmount: 5000 }).expect(200);
    const both = async () => (await Promise.all([send(11), send(12)])).map((r) => r.body.success);
    const first = await both();
    expect([...first].sort()).toEqual([false, true]);
    expect(await both()).toEqual(first);
    expect((await find(s, a.id)).paidAmount).toBe(5000);
  });

  describe('số tài khoản ảo', () => {
    it('khách chuyển vào VA; tiền báo qua VA hoặc số chính đều được ghi nhận', async () => {
      const s = await bankShop({ bankCode: 'BIDV', vaNumber: VA });
      const a = await order(s, 5000);
      expect(a.transfer).toMatchObject({ accountNumber: VA, bankCode: 'BIDV' });
      expect(a.transfer.qrImageUrl).toContain(VA);
      await hook(s, { accountNumber: ACCOUNT, subAccount: VA.toUpperCase(), content: a.transfer.content, transferAmount: 2000 }).expect(200);
      await hook(s, { accountNumber: VA, content: a.transfer.content, transferAmount: 1000 }).expect(200);
      await hook(s, { accountNumber: ACCOUNT, content: a.transfer.content, transferAmount: 2000 }).expect(200);
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
      expect((await list(s)).items.map((t) => [t.review, t.vaNumber])).toEqual([[undefined, undefined], [undefined, undefined], [undefined, VA.toUpperCase()]]);
    });

    it('shop từng lưu VA ở ô số tài khoản vẫn nhận được tiền', async () => {
      const s = await bankShop({ accountNumber: VA });
      const a = await order(s, 5000);
      await hook(s, { accountNumber: '777788889999', subAccount: VA, content: a.transfer.content, transferAmount: 5000 }).expect(200);
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'paid' });
    });

    it('bỏ VA rồi: đơn đặt trước vẫn nhận tiền vào VA cũ, đơn đặt sau thì cần kiểm tra', async () => {
      const s = await bankShop({ vaNumber: VA });
      const before = await order(s, 5000);
      await save(s, { accountNumber: '0000022222', vaNumber: '' }).expect(200);
      const after = await order(s, 7000);
      await hook(s, { subAccount: VA, content: before.transfer.content, transferAmount: 5000 }).expect(200);
      await hook(s, { subAccount: VA, content: after.transfer.content, transferAmount: 7000 }).expect(200);
      expect(await find(s, before.id)).toMatchObject({ paymentStatus: 'paid' });
      expect(await find(s, after.id)).toMatchObject({ paymentStatus: 'unpaid' });
      expect((await list(s)).items.map((t) => t.review)).toEqual(['OTHER_ACCOUNT', undefined]);
    });

    it('trường subAccount dạng lạ không làm mất giao dịch', async () => {
      const s = await bankShop();
      const a = await order(s, 5000);
      await hook(s, { subAccount: { la: 1 }, content: a.transfer.content, transferAmount: 5000 }).expect(200);
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'paid' });
    });
  });

  it('VietinBank: nội dung có SEVQR và vẫn khớp đơn; ngân hàng ngoài danh sách bị từ chối', async () => {
    const s = await bankShop({ bankCode: 'icb' });
    const a = await order(s, 5000);
    expect(a.transfer).toMatchObject({ bankCode: 'VietinBank', content: `SEVQR ${a.code.replace('-', '')}` });
    await hook(s, { content: `CT DEN ${a.transfer.content}`, transferAmount: 5000 }).expect(200);
    expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'paid' });
    expect((await save(s, { bankCode: 'NganHangLa' }).expect(400)).body.issues[0].message).toBe('Chọn ngân hàng trong danh sách');
  });

  describe('tình trạng nối SePay', () => {
    it('chờ, sai khóa, nhận được, đổi khóa thì chờ lại', async () => {
      const s = await bankShop();
      expect(await status(s)).toEqual({ state: 'waiting' });
      await hook(s, {}, 'sai').expect(401);
      expect(await status(s)).toMatchObject({ state: 'error', error: 'BAD_KEY' });
      await hook(s, {}).expect(200);
      expect(await status(s)).toMatchObject({ state: 'ok' });
      await hook(s, {}, 'sai').expect(401);
      expect((await status(s)).state).toBe('ok'); // cùng loại lỗi trong một phút: không ghi lại
      await post(s, 'account/webhook-key', { password: s.password }).expect(200);
      expect(await status(s)).toEqual({ state: 'waiting' });
    });

    it('tiền ra và tiền không mã cũng chứng tỏ đã nối; tài khoản khác thì báo lỗi cho tới khi nhận đúng', async () => {
      const s = await bankShop();
      await hook(s, { accountNumber: '0000099999' }).expect(200);
      expect(await status(s)).toMatchObject({ state: 'error', error: 'OTHER_ACCOUNT' });
      await hook(s, { transferType: 'out' }).expect(200);
      expect((await status(s)).state).toBe('ok');
      await hook(s, { accountNumber: '0000099999' }).expect(200);
      expect((await status(s)).state).toBe('ok');
      await save(s, { accountName: 'TEN MOI' }).expect(200);
      expect((await status(s)).state).toBe('ok');
      expect((await save(s, { accountNumber: '0000022222' }).expect(200)).body.sepay).toEqual({ state: 'waiting' });
    });

    it('tin không đọc được: trả 400, ghi lại cho shop và log không lộ nội dung', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      try {
        const s = await bankShop();
        await hook(s, { transactionDate: 'hom qua', content: 'NGUYEN VAN BI MAT' }).expect(400);
        expect(await status(s)).toMatchObject({ state: 'error', error: 'BAD_DATA' });
        const text = warn.mock.calls.map((c) => String(c[0])).join('\n');
        expect(text).toContain('transactionDate');
        expect(text).toContain(s.merchantId);
        expect(text).not.toMatch(/BI MAT|0000011111/);
      } finally {
        warn.mockRestore();
      }
    });
  });

  it('chỉ tính cần kiểm tra khi khoản lạ khớp số tiền của một đơn đang chờ; tiền riêng của shop thì không', async () => {
    const s = await bankShop();
    await order(s, 5000);
    await hook(s, { content: 'tra tien an trua', transferAmount: 4321 }).expect(200);
    expect(await count(s)).toBe(0);
    await hook(s, { content: 'khach quen ghi ma', transferAmount: 5000 }).expect(200);
    expect(await count(s)).toBe(1);
    const open = await list(s, 'check');
    expect(open).toMatchObject({ checkCount: 1, items: [{ amount: 5000, needsCheck: true }] });
    const all = await list(s);
    expect(all.items.map((t) => [t.amount, t.needsCheck])).toEqual([[5000, true], [4321, false]]);
    expect(all.items.every((t) => BankTransaction.strict().safeParse(t).success)).toBe(true);
  });

  describe('cộng vào đơn', () => {
    it('gợi ý đúng đơn, cộng xong đơn đủ tiền, hoàn tác trả về như cũ; có tên người làm', async () => {
      const s = await bankShop();
      const a = await order(s, 5000);
      await order(s, 9000);
      await hook(s, { content: 'quen ma', transferAmount: 5000 }).expect(200);
      const t = (await list(s)).items[0];
      const hints = (await http.get(`/v1/manage/payments/transactions/${t.id}/orders`).set(s.h).expect(200)).body.items;
      expect(hints.map((o: any) => [o.code, o.remaining, o.likely])).toEqual([[a.code, 5000, true], [expect.any(String), 9000, false]]);
      expect((await http.get(`/v1/manage/payments/transactions/${t.id}/orders`).query({ q: '%' }).set(s.h).expect(200)).body.items).toEqual([]);

      // Nhân viên cũng làm được, và được ghi tên.
      const staff = await registerShop(http);
      await addMember(s.merchantId, staff.userId, 'STAFF');
      const asStaff = { ...s, h: { ...staff.h, 'x-merchant-id': s.merchantId } };
      expect((await post(asStaff, `transactions/${t.id}/assign`, { orderCode: a.code }).expect(200)).body).toEqual({ orderCode: a.code, amount: 5000, excess: 0 });
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'paid', paidAmount: 5000 });
      const done = (await list(s)).items[0];
      expect(done).toMatchObject({ needsCheck: false, handled: { kind: 'ASSIGN', orderCode: a.code, amount: 5000 } });
      expect(done.handled.by).toBeTruthy();
      expect(await count(s)).toBe(0);
      expect((await post(s, `transactions/${t.id}/assign`, { orderCode: a.code }).expect(409)).body.code).toBe('ALREADY_HANDLED');

      await post(s, `actions/${done.handled.id}/undo`).expect(204);
      expect((await post(s, `actions/${done.handled.id}/undo`).expect(409)).body.code).toBe('ALREADY_UNDONE');
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
      expect((await list(s)).items[0]).toMatchObject({ needsCheck: true });
      expect((await adminSql('SELECT paid_at FROM orders WHERE id = $1', [a.id])).rows[0].paid_at).toBeNull();
      await post(s, `transactions/${t.id}/assign`, { orderCode: a.code }).expect(200);
    });

    it('hai người bấm cùng lúc: chỉ cộng một lần', async () => {
      const s = await bankShop();
      const a = await order(s, 9000);
      await hook(s, { content: 'x', transferAmount: 4000 }).expect(200);
      const t = (await list(s)).items[0];
      const rs = await Promise.all([1, 2, 3, 4].map(() => post(s, `transactions/${t.id}/assign`, { orderCode: a.code })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
      expect(await find(s, a.id)).toMatchObject({ paidAmount: 4000 });
      const action = (await list(s)).items[0].handled.id;
      const us = await Promise.all([1, 2, 3].map(() => post(s, `actions/${action}/undo`)));
      expect(us.map((r) => r.status).sort()).toEqual([204, 409, 409]);
      expect(await find(s, a.id)).toMatchObject({ paidAmount: 0 });
    });

    it('chuyển dư thì cộng tối đa phần còn thiếu; đơn hủy, đơn đủ tiền, khoản đã khớp thì từ chối', async () => {
      const s = await bankShop();
      const [a, b] = [await order(s, 5000), await order(s, 6000)];
      await hook(s, { content: 'x', transferAmount: 8000 }).expect(200);
      const t = (await list(s)).items[0];
      await http.put(`/v1/manage/orders/${b.id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
      expect((await post(s, `transactions/${t.id}/assign`, { orderCode: b.code }).expect(409)).body.code).toBe('ORDER_CANCELLED');
      await post(s, `transactions/${t.id}/assign`, { orderCode: 'DH-KHONGCO' }).expect(404);
      expect((await post(s, `transactions/${t.id}/assign`, { orderCode: a.code }).expect(200)).body).toMatchObject({ amount: 5000, excess: 3000 });
      const c = await order(s, 1000);
      await hook(s, { content: c.transfer.content }).expect(200);
      const matched = (await list(s)).items[0];
      expect((await post(s, `transactions/${matched.id}/assign`, { orderCode: a.code }).expect(409)).body.code).toBe('NOT_ASSIGNABLE');
      expect((await post(s, `transactions/${matched.id}/dismiss`).expect(409)).body.code).toBe('NOT_ASSIGNABLE');
      await hook(s, { content: 'y', transferAmount: 5000 }).expect(200);
      expect((await post(s, `transactions/${(await list(s)).items[0].id}/assign`, { orderCode: a.code }).expect(409)).body.code).toBe('ORDER_PAID');
    });
  });

  it('đánh dấu đã kiểm tra thì hết nhắc, hoàn tác thì nhắc lại', async () => {
    const s = await bankShop();
    await order(s, 5000);
    await hook(s, { transferAmount: 5000 }).expect(200);
    const t = (await list(s)).items[0];
    await post(s, `transactions/${t.id}/dismiss`).expect(204);
    expect(await count(s)).toBe(0);
    await post(s, `transactions/${t.id}/dismiss`).expect(409);
    const { handled } = (await list(s)).items[0];
    expect(handled.kind).toBe('DISMISS');
    await post(s, `actions/${handled.id}/undo`).expect(204);
    expect(await count(s)).toBe(1);
  });

  describe('"Đã nhận tiền"', () => {
    it('ghi phần còn thiếu; SePay báo sau thì không coi là khách trả dư; hoàn tác rồi cộng được', async () => {
      const s = await bankShop();
      const a = await order(s, 5000);
      expect((await post(s, `orders/${a.id}/received`, { amount: 4000 }).expect(409)).body.code).toBe('AMOUNT_CHANGED');
      const paid = (await post(s, `orders/${a.id}/received`, { amount: 5000 }).expect(200)).body;
      expect(ManageOrder.strict().safeParse(paid).success).toBe(true);
      expect(paid).toMatchObject({ paymentStatus: 'paid', received: { amount: 5000 } });
      expect((await post(s, `orders/${a.id}/received`, { amount: 5000 }).expect(409)).body.code).toBe('ORDER_PAID');
      const transfer = { id: ++txn, content: a.transfer.content, transferAmount: 5000 };
      await hook(s, transfer).expect(200, { success: false });
      const t = (await list(s)).items[0];
      expect(t).toMatchObject({ review: 'ALREADY_MARKED', orderCode: a.code, needsCheck: true });
      await post(s, `actions/${paid.received.id}/undo`).expect(204);
      await hook(s, transfer).expect(200, { success: false });
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'unpaid', paidAmount: 0 });
      expect((await find(s, a.id)).received).toBeUndefined();
      await post(s, `transactions/${t.id}/assign`, { orderCode: a.code }).expect(200);
      expect(await find(s, a.id)).toMatchObject({ paymentStatus: 'paid' });
    });

    it('hai người bấm cùng lúc chỉ ghi một lần; đơn hủy thì không; đơn trả khi nhận thì được', async () => {
      const s = await bankShop();
      const [a, b, c] = [await order(s, 5000), await order(s, 6000), await order(s, 7000, 'cod')];
      const rs = await Promise.all([1, 2, 3].map(() => post(s, `orders/${a.id}/received`, { amount: 5000 })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      await http.put(`/v1/manage/orders/${b.id}/status`).set(s.h).send({ status: 'cancelled' }).expect(200);
      expect((await post(s, `orders/${b.id}/received`, { amount: 6000 }).expect(409)).body.code).toBe('ORDER_CANCELLED');
      await post(s, `orders/${c.id}/received`, { amount: 7000 }).expect(200);
    });
  });

  it('chéo tenant: không xem, không xử lý được khoản và đơn của shop khác', async () => {
    const [a, b] = [await bankShop(), await bankShop({ accountNumber: '0000033333' })];
    const mine = await order(a, 5000);
    const theirs = await order(b, 5000);
    await hook(a, { transferAmount: 5000 }).expect(200);
    const t = (await list(a)).items[0];
    await http.get(`/v1/manage/payments/transactions/${t.id}/orders`).set(b.h).expect(404);
    await post(b, `transactions/${t.id}/assign`, { orderCode: theirs.code }).expect(404);
    await post(b, `transactions/${t.id}/dismiss`).expect(404);
    await post(b, `orders/${mine.id}/received`, { amount: 5000 }).expect(404);
    if (mine.code !== theirs.code) await post(a, `transactions/${t.id}/assign`, { orderCode: theirs.code }).expect(404);
    await post(a, `transactions/${t.id}/assign`, { orderCode: mine.code }).expect(200);
    const action = (await list(a)).items[0].handled.id;
    await post(b, `actions/${action}/undo`).expect(409);
    expect(await find(a, mine.id)).toMatchObject({ paidAmount: 5000 });
    expect([await count(a), await count(b)]).toEqual([0, 0]);
    expect((await status(b)).state).toBe('waiting');
  });

  it('quyền DB: không sửa số tiền, không xóa việc đã ghi', async () => {
    const s = await bankShop();
    const a = await order(s, 5000);
    await post(s, `orders/${a.id}/received`, { amount: 5000 }).expect(200);
    const c = await appRoleClient();
    try {
      await c.query(`SELECT set_config('app.merchant_id', $1, false)`, [s.merchantId]);
      await expect(c.query('UPDATE payment_actions SET amount = 1')).rejects.toThrow(/permission denied/);
      await expect(c.query('DELETE FROM payment_actions')).rejects.toThrow(/permission denied/);
      await c.query(`SELECT set_config('app.merchant_id', $1, false)`, [randomUUID()]);
      expect((await c.query('SELECT 1 FROM payment_actions')).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM sepay_status')).rowCount).toBe(0);
    } finally {
      await c.end();
    }
  });

  it('thư báo khoản cần kiểm tra: một thư mỗi khoản, không có nội dung chuyển khoản; xử lý trước khi gửi thì thôi', async () => {
    const s = await bankShop();
    const email = { enabled: true, smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: 'shop@gmail.com', smtpPassword: 'mat-khau-gia', recipients: ['a@example.com'], onNewOrder: false, onPaid: true, onBooking: false, password: s.password };
    await http.put('/v1/manage/alerts').set(s.h).send(email).expect(200);
    await order(s, 5000);
    const alerts = app.get(AlertsService);
    await hook(s, { content: 'tien an trua', transferAmount: 111 }).expect(200);
    await hook(s, { content: 'TRAN THI KIN', transferAmount: 5000 }).expect(200);
    expect(await alerts.dispatchDue()).toBe(1);
    expect(mailer.sent[0]!.message.subject).toContain('Khoản 5.000đ cần kiểm tra');
    expect(mailer.sent[0]!.message.text).toContain('Không tìm thấy mã đơn');
    expect(mailer.sent[0]!.message.text).not.toMatch(/KIN|0000011111/);
    await hook(s, { transferAmount: 5000 }).expect(200);
    await post(s, `transactions/${(await list(s)).items[0].id}/dismiss`).expect(204);
    await alerts.dispatchDue();
    expect(mailer.sent).toHaveLength(1);
  });
});

describe('Nạp ví qua VA của nền tảng', () => {
  it('ví hiện số VA và nội dung của VietinBank; tiền vào VA được cộng, tài khoản lạ thì không', async () => {
    await resetDb();
    const app = await createTestApp({ platformBank: { bankCode: 'VietinBank', vaNumber: VA } });
    try {
      const http = request(app.getHttpServer());
      const s = await registerShop(http);
      const wallet = async () => (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
      const w = await wallet();
      expect(w.topup).toMatchObject({ accountNumber: VA, content: `SEVQR ${w.topupCode}` });
      const send = (patch: object) =>
        http.post('/v1/public/webhooks/sepay-platform').set('authorization', `Apikey ${TEST_PLATFORM_BANK.webhookKey}`).send({ id: ++id, transactionDate: NOW(), accountNumber: TEST_PLATFORM_BANK.accountNumber, content: w.topup.content, transferType: 'in', transferAmount: 100000, ...patch });
      let id = 900;
      await send({ subAccount: VA }).expect(200);
      await send({ accountNumber: VA }).expect(200);
      expect((await wallet()).balance).toBe(200);
      await send({ accountNumber: '123123123' }).expect(200);
      expect((await wallet()).balance).toBe(200);
      await platformTransfer(http, { content: w.topupCode, amount: 100000 }).expect(200);
      expect((await wallet()).balance).toBe(300);
    } finally {
      await app.close();
    }
  });
});
