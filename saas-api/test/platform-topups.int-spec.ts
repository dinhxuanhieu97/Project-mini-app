import { operator } from './platform-fixture';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { setPlatformAdmin } from '../scripts/platform-admin';
import { TEST_DB_ADMIN_URL, addMember, appRoleClient, createTestApp, platformTransfer, registerShop, resetDb, type Shop } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

describe('Quản trị nền tảng: tiền nạp không khớp', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  async function setup() {
    const op = await operator(http);
    const shop = await registerShop(http, 'Luna Spa');
    const code = (await http.get('/v1/manage/wallet').set(shop.h).expect(200)).body.topupCode as string;
    await platformTransfer(http, { content: 'chuyen tien nap vi', amount: 300000 }).expect(200);
    const open = (await http.get('/v1/platform/topups').set(op.h).expect(200)).body;
    return { op, shop, code, tx: open[0] };
  }
  const balance = async (s: Shop) => (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;

  it('đăng nhập chỉ chuyển ngôn ngữ của tài khoản cho BFF, không ghi theo x-locale', async () => {
    const op = await operator(http);
    await http.post('/v1/auth/locale').set(op.portal).send({ locale: 'zh-CN' }).expect(200);
    const res = await http.post('/v1/platform/auth/login').set('x-locale', 'en')
      .send({ email: op.email, password: op.password, otp: op.codes.shift() }).expect(200);
    expect(res.body.user).toEqual({ locale: 'zh-CN' });
    expect((await http.get('/v1/auth/me').set(op.portal).expect(200)).body.user.locale).toBe('zh-CN');
  });

  it('lỗi đăng nhập, thiếu lý do và giao dịch đã xử lý theo từng phiên', async () => {
    const { op, tx } = await setup();
    const close = (locale: string, note: string) => http.post('/v1/platform/topups/' + tx.id + '/close')
      .set(op.h).set('x-locale', locale).send({ resolution: 'IGNORED', password: op.password, note });
    await close('en', 'Đối chiếu').expect(200);
    const results = await Promise.all([
      ['vi', 'Email hoặc mật khẩu', 'Ghi chú lý do', 'Giao dịch này đã được xử lý'],
      ['en', 'Wrong email or password', 'Enter a reason', 'This transaction has already been processed'],
      ['zh-CN', '邮箱或密码', '请填写原因', '该交易已处理'],
    ].map(async ([locale, wrong, reason, handled]) => {
      const r = await http.post('/v1/platform/auth/login').set('x-locale', locale!)
        .send({ email: op.email, password: op.password + 'x' }).expect(401);
      const missing = await close(locale!, ' ').expect(400);
      const duplicate = await close(locale!, 'x').expect(409);
      return { wrong, reason, handled, login: r.body.message, issue: missing.body.issues[0].message, conflict: duplicate.body.message };
    }));
    for (const result of results) {
      expect(result.login).toContain(result.wrong);
      expect(result.issue).toBe(result.reason);
      expect(result.conflict).toBe(result.handled);
    }
    expect((await http.get('/v1/platform/topups?status=done').set(op.h).set('x-locale', 'en')).body[0].note).toBe('Đối chiếu');
  });

  it('danh sách cần xem lại; tra mã nạp ra đúng shop; gán thì cộng đủ tiền, ghi sổ, lưu người duyệt', async () => {
    const { op, shop, code, tx } = await setup();
    expect(tx).toMatchObject({ amount: 300000, content: 'chuyen tien nap vi', review: 'UNMATCHED', resolution: null });
    expect((await http.get(`/v1/platform/wallets/${code.toLowerCase()}`).set(op.h).expect(200)).body).toEqual({ topupCode: code, merchantName: 'Luna Spa' });
    await http.get('/v1/platform/wallets/NAP0000000000').set(op.h).expect(404);

    const r = await http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send({ code, note: 'Shop gửi ảnh chụp chuyển khoản', password: op.password }).expect(200);
    expect(r.body).toEqual({ merchantName: 'Luna Spa', balance: 300 });
    const w = await balance(shop);
    expect(w.balance).toBe(300);
    expect(w.ledger[0]).toMatchObject({ kind: 'topup', delta: 300, note: 'Nạp 300.000đ bằng chuyển khoản (đối soát tay)' });

    expect((await http.get('/v1/platform/topups').set(op.h).expect(200)).body).toEqual([]);
    const done = (await http.get('/v1/platform/topups?status=done').set(op.h).expect(200)).body;
    expect(done[0]).toMatchObject({ id: tx.id, resolution: 'ASSIGNED', merchantName: 'Luna Spa', resolvedBy: 'ops@example.com', note: 'Shop gửi ảnh chụp chuyển khoản' });
  });

  it('không gán hai lần, kể cả gửi cùng lúc; đã gán thì không đóng được', async () => {
    const { op, code, tx, shop } = await setup();
    const body = { code, note: 'x', password: op.password };
    const rs = await Promise.all([1, 2, 3].map(() => http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send(body)));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await balance(shop)).balance).toBe(300);
    expect((await http.post(`/v1/platform/topups/${tx.id}/close`).set(op.h).send({ resolution: 'REFUNDED', note: 'x', password: op.password }).expect(409)).body.code).toBe('ALREADY_HANDLED');
  });

  it('đóng giao dịch (đã hoàn tiền / bỏ qua) không cộng cho ai; giao dịch đã tự khớp thì không xử lý tay được', async () => {
    const { op, shop, code, tx } = await setup();
    await http.post(`/v1/platform/topups/${tx.id}/close`).set(op.h).send({ resolution: 'REFUNDED', note: 'Đã chuyển trả người gửi', password: op.password }).expect(200);
    expect((await balance(shop)).balance).toBe(0);
    expect((await http.get('/v1/platform/topups?status=done').set(op.h)).body[0]).toMatchObject({ resolution: 'REFUNDED', merchantName: null });
    await http.post(`/v1/platform/topups/${tx.id}/close`).set(op.h).send({ resolution: 'BOGUS', note: 'x', password: op.password }).expect(400);

    await platformTransfer(http, { content: code, amount: 50000 }).expect(200); // tự khớp
    const auto = (await admin(`SELECT id FROM platform_bank_transactions WHERE review IS NULL`)).rows[0].id;
    await http.post(`/v1/platform/topups/${auto}/assign`).set(op.h).send({ code, note: 'x', password: op.password }).expect(409);
    expect((await balance(shop)).balance).toBe(50);
  });

  it('phải nhập đúng mật khẩu; ghi chú bắt buộc; mã nạp sai thì 404', async () => {
    const { op, code, tx } = await setup();
    expect((await http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send({ code, note: 'x', password: 'sai' }).expect(400)).body.code).toBe('WRONG_PASSWORD');
    await http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send({ code, note: ' ', password: op.password }).expect(400);
    expect((await http.post(`/v1/platform/topups/${tx.id}/assign`).set(op.h).send({ code: 'NAP0000000000', note: 'x', password: op.password }).expect(404)).body.code).toBe('WALLET_NOT_FOUND');
    expect((await http.get('/v1/platform/topups').set(op.h)).body).toHaveLength(1);
  });

  it('chủ shop, STAFF, chưa đăng nhập đều bị chặn; /auth/me báo đúng quyền; thu quyền thì mất ngay', async () => {
    const { op, shop, code, tx } = await setup();
    const staff = await registerShop(http);
    await addMember(shop.merchantId, staff.userId, 'STAFF');
    for (const h of [shop.h, staff.h]) {
      expect((await http.get('/v1/platform/topups').set(h).expect(403)).body.code).toBe('ADMIN_SESSION_REQUIRED');
      await http.post(`/v1/platform/topups/${tx.id}/assign`).set(h).send({ code, note: 'x', password: shop.password }).expect(403);
    }
    await http.get('/v1/platform/topups').expect(401);
    expect((await http.get('/v1/auth/me').set(op.portal).expect(200)).body.user.isPlatformAdmin).toBe(true);
    expect((await http.get('/v1/auth/me').set(shop.h).expect(200)).body.user.isPlatformAdmin).toBe(false);
    await setPlatformAdmin(TEST_DB_ADMIN_URL, 'ops@example.com', false);
    await http.get('/v1/platform/topups').set(op.h).expect(401);
  });

  it('role ứng dụng: không tự cấp quyền quản trị, không gọi hàm gán khi không phải quản trị, shop không thấy giao dịch chưa khớp', async () => {
    const { shop, code, tx } = await setup();
    const c = await appRoleClient();
    try {
      await expect(c.query('INSERT INTO platform_admins (user_id) VALUES ($1)', [shop.userId])).rejects.toThrow(/permission denied/);
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.user_id', $1, true), set_config('app.merchant_id', $2, true)`, [shop.userId, shop.merchantId]);
      await expect(c.query('SELECT platform_assign_topup($1, $2, $3, 10)', [tx.id, code, 'x'])).rejects.toThrow(/not platform admin/);
      await c.query('ROLLBACK');
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.user_id', $1, true), set_config('app.merchant_id', $2, true)`, [shop.userId, shop.merchantId]);
      expect((await c.query('SELECT 1 FROM platform_bank_transactions')).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM wallets')).rowCount).toBe(1);
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
  });
});
