import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { setPlatformAdmin } from '../scripts/platform-admin';
import { parseVatRate } from '../src/wallet/wallet.service';
import { TEST_DB_ADMIN_URL, addMember, appRoleClient, createTestApp, platformTransfer, registerShop, resetDb, topUp, type Shop } from './helpers';

describe('Hóa đơn tiền nạp và thông tin xuất hóa đơn (S84)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const billing = async (s: Shop) => (await http.get('/v1/manage/billing').set(s.h).expect(200)).body;
  const company = { buyerType: 'company', taxCode: '0312345678', legalName: 'Công ty TNHH Luna Spa', address: '12 Lê Lợi, Quận 1, TP.HCM', email: 'KeToan@luna.vn' };
  async function ops() {
    const op = await registerShop(http, 'Nền tảng', 'ops@example.com');
    await setPlatformAdmin(TEST_DB_ADMIN_URL, 'ops@example.com', true);
    return op;
  }
  const pending = async (op: Shop) => (await http.get('/v1/platform/invoices').set(op.h).expect(200)).body;
  const issue = (op: Shop, id: string, body: object = {}) =>
    http.post(`/v1/platform/invoices/${id}/issue`).set(op.h).send({ series: '1C26TAA', no: '123', issuedOn: '2026-12-06', password: op.password, ...body });

  it('mỗi lần nạp lập một hóa đơn chờ xuất; giá đã gồm VAT 10%, tách tiền trước thuế và tiền thuế', async () => {
    const s = await registerShop(http);
    await topUp(http, s, 300000);
    const b = await billing(s);
    expect(b.profile).toBeNull();
    expect(b.invoices).toHaveLength(1);
    expect(b.invoices[0]).toMatchObject({ credits: 300, totalVnd: 300000, vatRate: 10, pretaxVnd: 272727, vatVnd: 27273, status: 'PENDING', invoiceNo: null });
    // SePay gửi lặp không lập hóa đơn thứ hai.
    const w = (await http.get('/v1/manage/wallet').set(s.h)).body;
    await platformTransfer(http, { id: 42, content: w.topupCode, amount: 100500 }).expect(200);
    await platformTransfer(http, { id: 42, content: w.topupCode, amount: 100500 }).expect(200);
    const list = (await billing(s)).invoices;
    expect(list.map((i: any) => [i.credits, i.totalVnd])).toEqual([[100, 100500], [300, 300000]]);
  });

  it('thông tin xuất hóa đơn: kiểm mã số thuế, doanh nghiệp bắt buộc có; cá nhân không cần; STAFF không xem được', async () => {
    const s = await registerShop(http);
    await http.put('/v1/manage/billing').set(s.h).send({ ...company, taxCode: '' }).expect(400);
    await http.put('/v1/manage/billing').set(s.h).send({ ...company, taxCode: '12345' }).expect(400);
    await http.put('/v1/manage/billing').set(s.h).send({ ...company, email: 'sai' }).expect(400);
    const saved = (await http.put('/v1/manage/billing').set(s.h).send({ ...company, taxCode: '0312 345 678-001' }).expect(200)).body;
    expect(saved).toEqual({ ...company, taxCode: '0312345678-001', email: 'ketoan@luna.vn' });
    await http.put('/v1/manage/billing').set(s.h).send({ buyerType: 'personal', legalName: 'Nguyễn An', address: 'Hà Nội', email: 'an@example.com' }).expect(200);
    expect((await billing(s)).profile).toMatchObject({ buyerType: 'personal', taxCode: null });
    const staff = await registerShop(http);
    await addMember(s.merchantId, staff.userId, 'STAFF');
    await http.get('/v1/manage/billing').set({ ...staff.h, 'x-merchant-id': s.merchantId }).expect(403);
  });

  it('quản trị viên ghi số hóa đơn: chụp lại người mua lúc xuất; không ghi hai lần, không trùng số; shop thấy số hóa đơn', async () => {
    const op = await ops();
    const s = await registerShop(http, 'Luna Spa');
    await http.put('/v1/manage/billing').set(s.h).send(company).expect(200);
    await topUp(http, s, 300000);
    await topUp(http, s, 200000);
    const list = await pending(op);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ merchantName: 'Luna Spa', totalVnd: 300000, buyer: { taxCode: '0312345678', legalName: 'Công ty TNHH Luna Spa' } });

    expect((await issue(op, list[0].id, { password: 'sai' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
    await issue(op, list[0].id, { no: '12a' }).expect(400);
    await issue(op, list[0].id).expect(200);
    expect((await issue(op, list[0].id, { no: '124' }).expect(409)).body.code).toBe('ALREADY_ISSUED');
    expect((await issue(op, list[1].id).expect(409)).body.code).toBe('INVOICE_NO_TAKEN');

    await http.put('/v1/manage/billing').set(s.h).send({ ...company, legalName: 'Tên mới' }).expect(200);
    const issued = (await http.get('/v1/platform/invoices?status=issued').set(op.h).expect(200)).body;
    expect(issued[0]).toMatchObject({ invoiceSeries: '1C26TAA', invoiceNo: '123', issuedOn: '2026-12-06', issuedBy: 'ops@example.com', buyer: { legalName: 'Công ty TNHH Luna Spa' } });
    expect((await pending(op))[0].buyer.legalName).toBe('Tên mới');
    const mine = (await billing(s)).invoices.find((i: any) => i.id === list[0].id);
    expect(mine).toMatchObject({ status: 'ISSUED', invoiceSeries: '1C26TAA', invoiceNo: '123', issuedOn: '2026-12-06' });
    await http.get('/v1/platform/invoices').set(s.h).expect(403);
  });

  it('gán tay tiền nạp không khớp cũng lập hóa đơn; tiền dưới 1.000đ không gán được', async () => {
    const op = await ops();
    const s = await registerShop(http);
    const code = (await http.get('/v1/manage/wallet').set(s.h)).body.topupCode;
    await platformTransfer(http, { content: 'nap vi', amount: 50000 }).expect(200);
    await platformTransfer(http, { content: code, amount: 500 }).expect(200);
    const open = (await http.get('/v1/platform/topups').set(op.h).expect(200)).body;
    const small = open.find((t: any) => t.amount === 500);
    expect(small.review).toBe('TOO_SMALL');
    expect((await http.post(`/v1/platform/topups/${small.id}/assign`).set(op.h).send({ code, note: 'x', password: op.password }).expect(422)).body.code).toBe('AMOUNT_TOO_SMALL');
    await http.post(`/v1/platform/topups/${small.id}/close`).set(op.h).send({ resolution: 'REFUNDED', note: 'Trả lại 500đ', password: op.password }).expect(200);
    const big = open.find((t: any) => t.amount === 50000);
    await http.post(`/v1/platform/topups/${big.id}/assign`).set(op.h).send({ code, note: 'Shop gửi ảnh', password: op.password }).expect(200);
    expect((await billing(s)).invoices.map((i: any) => [i.credits, i.totalVnd])).toEqual([[50, 50000]]);
  });

  it('không chịu thuế: hóa đơn không tách thuế', async () => {
    const kct = await createTestApp({ vatRate: null });
    try {
      const h = request(kct.getHttpServer());
      const s = await registerShop(h);
      await topUp(h, s, 300000);
      const inv = (await h.get('/v1/manage/billing').set(s.h).expect(200)).body.invoices[0];
      expect(inv).toMatchObject({ vatRate: null, pretaxVnd: 300000, vatVnd: 0 });
    } finally {
      await kct.close();
    }
    expect(parseVatRate(undefined)).toBe(10);
    expect(parseVatRate('KCT')).toBeNull();
    expect(parseVatRate('8')).toBe(8);
    expect(() => parseVatRate('mười')).toThrow();
  });

  it('chéo tenant: shop chỉ thấy hóa đơn và thông tin của mình; role ứng dụng không tự lập hay xuất hóa đơn', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await http.put('/v1/manage/billing').set(a.h).send(company).expect(200);
    await topUp(http, a, 100000);
    expect(await billing(b)).toEqual({ profile: null, invoices: [] });
    const inv = (await billing(a)).invoices[0];
    const c = await appRoleClient();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true), set_config('app.user_id', $2, true)`, [b.merchantId, b.userId]);
      expect((await c.query('SELECT 1 FROM invoices')).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM billing_profiles')).rowCount).toBe(0);
      await expect(c.query(`INSERT INTO billing_profiles (merchant_id, buyer_type, legal_name, address, email) VALUES ($1, 'personal', 'x', 'x', 'x@x.vn')`, [a.merchantId])).rejects.toThrow(/row-level security/);
      await c.query('ROLLBACK');
      await expect(c.query(`INSERT INTO invoices (merchant_id, bank_tx_id, credits, total_vnd, pretax_vnd, vat_vnd, paid_at) VALUES ($1, gen_random_uuid(), 1, 1, 1, 0, now())`, [a.merchantId])).rejects.toThrow(/permission denied/);
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true), set_config('app.user_id', $2, true)`, [a.merchantId, a.userId]);
      await expect(c.query(`SELECT platform_issue_invoice($1, 'X', '1', current_date)`, [inv.id])).rejects.toThrow(/not platform admin/);
      await c.query('ROLLBACK');
      await expect(c.query(`SELECT wallet_credit_tx(gen_random_uuid(), $1, 10, 'x', 'x')`, [a.merchantId])).rejects.toThrow(/permission denied/);
    } finally {
      await c.end();
    }
  });
});
