import { operator, enableOtp } from './platform-fixture';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { setPlatformAdmin } from '../scripts/platform-admin';
import { InvoiceRemindersService, invoiceReminderMessage } from '../src/alerts/invoice-reminders.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_DB_ADMIN_URL, TestClock, appRoleClient, createTestApp, registerShop, resetDb, topUp, type Shop, NoVerifyMailSender } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

describe('Thay thế, sửa số và nhắc hóa đơn chờ xuất (S85)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let reminders: InvoiceRemindersService;
  const mailer = new NoVerifyMailSender();
  const clock = new TestClock();

  beforeAll(async () => {
    app = await createTestApp({ mailer, platformSmtp: true, alertClock: clock });
    http = request(app.getHttpServer());
    reminders = app.get(InvoiceRemindersService);
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
  });

  const company = { buyerType: 'company', taxCode: '0312345678', legalName: 'Công ty A', address: 'Q1', email: 'ketoan@a.vn' };
  async function setup() {
    const op = await operator(http);
    const s = await registerShop(http, 'Luna Spa');
    await http.put('/v1/manage/billing').set(s.h).send(company).expect(200);
    await topUp(http, s, 300000);
    await topUp(http, s, 200000);
    const [a, b] = (await http.get('/v1/platform/invoices').set(op.h).expect(200)).body;
    const issue = (id: string, no: string) =>
      http.post(`/v1/platform/invoices/${id}/issue`).set(op.h).send({ series: '1C26TAA', no, issuedOn: '2026-12-06', password: op.password }).expect(200);
    return { op, s, a, b, issue };
  }
  const revise = (op: Shop, id: string, body: object) =>
    http.post(`/v1/platform/invoices/${id}/revise`).set(op.h).send({ action: 'REPLACED', series: '1C26TAA', no: '9', issuedOn: '2026-12-07', reason: 'Sai tên người mua', password: op.password, ...body });
  const issued = async (op: Shop) => (await http.get('/v1/platform/invoices?status=issued').set(op.h).expect(200)).body;

  it('thay thế: ghi số mới, số cũ vào nhật ký, chụp lại người mua; shop thấy hóa đơn bị thay thế', async () => {
    const { op, s, a, issue } = await setup();
    await issue(a.id, '1');
    await http.put('/v1/manage/billing').set(s.h).send({ ...company, legalName: 'Công ty A (tên đúng)' }).expect(200);
    await revise(op, a.id, {}).expect(200);
    const inv = (await issued(op)).find((i: any) => i.id === a.id);
    expect(inv).toMatchObject({ invoiceNo: '9', issuedOn: '2026-12-07', buyer: { legalName: 'Công ty A (tên đúng)' } });
    expect(inv.history).toEqual([
      expect.objectContaining({ action: 'REPLACED', series: '1C26TAA', no: '1', issuedOn: '2026-12-06', reason: 'Sai tên người mua', by: 'ops@example.com' }),
    ]);
    const mine = (await http.get('/v1/manage/billing').set(s.h).expect(200)).body.invoices.find((i: any) => i.id === a.id);
    expect(mine).toMatchObject({ invoiceNo: '9', replaces: [{ series: '1C26TAA', no: '1', issuedOn: '2026-12-06' }] });
  });

  it('sửa số ghi nhầm: giữ người mua đã chụp; shop không thấy dòng sửa nhầm', async () => {
    const { op, s, a, issue } = await setup();
    await issue(a.id, '1');
    await http.put('/v1/manage/billing').set(s.h).send({ ...company, legalName: 'Tên khác' }).expect(200);
    await revise(op, a.id, { action: 'CORRECTED', no: '11', issuedOn: '2026-12-06', reason: 'Gõ nhầm số' }).expect(200);
    const inv = (await issued(op)).find((i: any) => i.id === a.id);
    expect(inv).toMatchObject({ invoiceNo: '11', buyer: { legalName: 'Công ty A' }, history: [expect.objectContaining({ action: 'CORRECTED', no: '1' })] });
    expect((await http.get('/v1/manage/billing').set(s.h)).body.invoices.find((i: any) => i.id === a.id).replaces).toEqual([]);
  });

  it('chặn: chưa ghi số, trùng số hiện tại, trùng số hóa đơn khác, ngày thay thế trước ngày cũ, sai mật khẩu, thiếu lý do, không phải quản trị', async () => {
    const { op, s, a, b, issue } = await setup();
    expect((await revise(op, a.id, {}).expect(409)).body.code).toBe('NOT_ISSUED');
    await issue(a.id, '1');
    await issue(b.id, '2');
    await revise(op, a.id, { no: '1' }).expect(400);
    expect((await revise(op, a.id, { no: '2' }).expect(409)).body.code).toBe('INVOICE_NO_TAKEN');
    await revise(op, a.id, { issuedOn: '2026-12-05' }).expect(400);
    expect((await revise(op, a.id, { password: 'sai' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
    await revise(op, a.id, { reason: ' ' }).expect(400);
    await revise(op, a.id, { action: 'XOA' }).expect(400);
    await http.post(`/v1/platform/invoices/${a.id}/revise`).set(s.h).send({}).expect(403);
    expect((await issued(op)).find((i: any) => i.id === a.id)).toMatchObject({ invoiceNo: '1', history: [] });
  });

  it('nhật ký bất biến; role ứng dụng không tự ghi; shop khác không thấy', async () => {
    const { op, a, issue } = await setup();
    await issue(a.id, '1');
    await revise(op, a.id, {}).expect(200);
    await expect(admin(`UPDATE invoice_revisions SET reason = 'x'`)).rejects.toThrow(/append-only/);
    await expect(admin('DELETE FROM invoice_revisions')).rejects.toThrow(/append-only/);
    const other = await registerShop(http, 'Shop B');
    const c = await appRoleClient();
    try {
      await expect(c.query(`INSERT INTO invoice_revisions (invoice_id, action, old_series, old_no, old_issued_on, reason, created_by) VALUES ($1, 'CORRECTED', 'X', '1', current_date, 'x', $2)`, [a.id, other.userId])).rejects.toThrow(/permission denied/);
      await expect(c.query('SELECT 1 FROM platform_reminders')).rejects.toThrow(/permission denied/);
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true), set_config('app.user_id', $2, true)`, [other.merchantId, other.userId]);
      expect((await c.query('SELECT 1 FROM invoice_revisions')).rowCount).toBe(0);
      await expect(c.query(`SELECT platform_revise_invoice($1, 'CORRECTED', 'X', '5', current_date, 'x')`, [a.id])).rejects.toThrow(/not platform admin/);
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
  });

  it('đếm chờ xuất và quá hạn cho menu quản trị', async () => {
    const { op, a } = await setup();
    expect((await http.get('/v1/platform/invoices/summary').set(op.h).expect(200)).body).toEqual({ pending: 2, overdue: 0 });
    await admin(`UPDATE invoices SET created_at = now() - interval '25 hours' WHERE id = $1`, [a.id]);
    expect((await http.get('/v1/platform/invoices/summary').set(op.h)).body).toEqual({ pending: 2, overdue: 1 });
    expect((await http.get('/v1/platform/invoices').set(op.h)).body.map((i: any) => i.overdue)).toEqual([true, false]);
  });

  it('nhắc quản trị viên: chỉ khi có hóa đơn chờ quá 1 ngày, tối đa một lần mỗi ngày, gửi lỗi thì thử lại sau 30 phút', async () => {
    const { op, a, b, issue } = await setup();
    await operator(http, 'SUPER', 'ops2@example.com');
    await operator(http, 'SUPPORT', 'support@example.com');
    await operator(http, 'VIEWER', 'viewer@example.com');
    mailer.sent.length = 0;
    expect(await reminders.run()).toBe(0); // chưa quá hạn
    clock.advance(25 * 3600_000);
    mailer.failWith = 'SMTP từ chối';
    expect(await reminders.run()).toBe(0);
    expect((await admin('SELECT last_error FROM platform_reminders')).rows[0].last_error).toBe('SMTP từ chối');
    mailer.failWith = null;
    expect(await reminders.run()).toBe(0); // chờ 30 phút mới thử lại
    clock.advance(31 * 60_000);
    expect(await reminders.run()).toBe(1);
    const m = mailer.sent.at(-1)!.message;
    expect([...m.to].sort()).toEqual(['ops2@example.com', 'ops@example.com']);
    expect(m.subject).toBe('[Mini App Portal] 2 hóa đơn tiền nạp chờ xuất quá 1 ngày');
    expect(m.text).toContain('http://portal.test/platform/invoices');
    expect(m.text).not.toContain('Luna Spa');
    expect(await reminders.run()).toBe(0); // đã gửi hôm nay
    clock.advance(24 * 3600_000);
    await issue(a.id, '1');
    await issue(b.id, '2');
    expect(await reminders.run()).toBe(0); // hết hóa đơn chờ
    expect(mailer.sent).toHaveLength(1);
    await http.get('/v1/platform/invoices').set(op.h).expect(200);
  });

  it('không có quản trị viên hoặc chưa cấu hình SMTP nền tảng thì không gửi', async () => {
    const s = await registerShop(http);
    await topUp(http, s, 100000);
    clock.advance(25 * 3600_000);
    expect(await reminders.run()).toBe(0);
    const off = await createTestApp({ mailer, alertClock: clock });
    try {
      await enableOtp(request(off.getHttpServer()), s);
      await setPlatformAdmin(TEST_DB_ADMIN_URL, s.email, true, 'SUPER');
      expect(await off.get(InvoiceRemindersService).run()).toBe(0);
    } finally {
      await off.close();
    }
    expect(mailer.sent).toHaveLength(0);
    expect(invoiceReminderMessage(3, 1, new Date('2026-12-06T03:00:00Z'), null).text).toContain('06/12/2026');
  });
});

it('ADMIN_URL trỏ đúng trang hóa đơn mới', () => {
  const msg = invoiceReminderMessage(2, 1, new Date(), 'http://portal.test', 'https://admin.example.com/');
  expect(msg.text).toContain('https://admin.example.com/invoices');
  expect(msg.text).not.toContain('portal.test');
});
