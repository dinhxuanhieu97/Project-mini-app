import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { extractTopupCodes } from '../src/wallet/wallet.service';
import { TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK, addMember, appRoleClient, createTestApp, platformTransfer, registerShop, resetDb, topUp, type Shop } from './helpers';

async function admin(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

describe('Ví Credit', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const wallet = async (s: Shop, q: object = {}) => (await http.get('/v1/manage/wallet').set(s.h).query(q).expect(200)).body;
  const claim = (s: Shop, key: string) => http.post(`/v1/manage/addons/${key}/claim`).set(s.h);

  it('ví mới số dư 0, có mã nạp cố định và tài khoản nền tảng; QR điền sẵn số tiền', async () => {
    const s = await registerShop(http);
    const w = await wallet(s);
    expect(w.balance).toBe(0);
    expect(w.topupCode).toMatch(/^NAP[0-9A-F]{10}$/);
    expect(w.topup).toMatchObject({ bankCode: 'MBBank', accountNumber: TEST_PLATFORM_BANK.accountNumber, accountName: 'NEN TANG TEST', content: w.topupCode });
    expect(w.ledger).toEqual([]);
    expect((await wallet(s)).topupCode).toBe(w.topupCode);
    const qr = new URL((await wallet(s, { amount: 500000 })).topup.qrUrl);
    expect(qr.searchParams.get('amount')).toBe('500000');
    expect(qr.searchParams.get('des')).toBe(w.topupCode);
    await http.get('/v1/manage/wallet').set(s.h).query({ amount: '-1' }).expect(400);
  });

  it('nạp bằng chuyển khoản: số dư tăng đúng, ghi sổ cái; SePay gửi lặp thì không cộng hai lần', async () => {
    const s = await registerShop(http);
    const code = (await wallet(s)).topupCode as string;
    // Ngân hàng đổi chữ thường và chèn dấu gạch vẫn khớp.
    const content = `IB ${code.slice(0, 6).toLowerCase()}-${code.slice(6)} chuyen tien`;
    await platformTransfer(http, { id: 1, content, amount: 300000 }).expect(200);
    await platformTransfer(http, { id: 1, content, amount: 300000 }).expect(200);
    await platformTransfer(http, { id: 2, content: code, amount: 200000 }).expect(200);
    const w = await wallet(s);
    expect(w.balance).toBe(500);
    expect(w.ledger.map((l: any) => [l.kind, l.delta, l.balanceAfter, l.note])).toEqual([
      ['topup', 200, 500, 'Nạp 200.000đ bằng chuyển khoản'],
      ['topup', 300, 300, 'Nạp 300.000đ bằng chuyển khoản'],
    ]);
    // Tiền lẻ dưới 1.000đ không quy đổi; dưới 1.000đ thì để quản trị viên xử lý tay.
    await platformTransfer(http, { id: 3, content: code, amount: 150500 }).expect(200);
    await platformTransfer(http, { id: 4, content: code, amount: 999 }).expect(200);
    const w2 = await wallet(s);
    expect(w2.balance).toBe(650);
    expect(w2.ledger[0].note).toBe('Nạp 150.500đ bằng chuyển khoản (lẻ 500đ không quy đổi)');
    expect((await admin(`SELECT review, merchant_id FROM platform_bank_transactions WHERE amount = 999`)).rows[0]).toEqual({ review: 'TOO_SMALL', merchant_id: null });
  });

  it('mua tiện ích trừ Credit; thiếu Credit thì 402, không cấp gì, không ghi sổ', async () => {
    const s = await registerShop(http);
    expect((await claim(s, 'branch-1').expect(402)).body.code).toBe('INSUFFICIENT_CREDIT');
    expect((await admin('SELECT count(*)::int AS n FROM entitlements')).rows[0].n).toBe(0);
    await topUp(http, s, 600000);
    await claim(s, 'branch-1').expect(201);
    const w = await wallet(s);
    expect(w.balance).toBe(101);
    expect(w.ledger[0]).toMatchObject({ kind: 'addon', delta: -499, balanceAfter: 101, note: 'Mua +1 chi nhánh' });
    const r = await claim(s, 'storage-5gb').expect(402);
    expect(r.body.message).toContain('101 Credit');
    expect((await wallet(s)).balance).toBe(101);
  });

  it('mua song song không làm số dư âm: đủ tiền cho 1 lần thì chỉ 1 lần thành công', async () => {
    const s = await registerShop(http);
    await topUp(http, s, 499000);
    const results = await Promise.all(Array.from({ length: 6 }, () => claim(s, 'branch-1')));
    expect(results.map((r) => r.status).sort()).toEqual([201, 402, 402, 402, 402, 402]);
    const w = await wallet(s);
    expect(w.balance).toBe(0);
    const sum = (await admin('SELECT sum(delta)::bigint AS s FROM credit_ledger WHERE merchant_id = $1', [s.merchantId])).rows[0].s;
    expect(Number(sum)).toBe(0);
    expect((await admin(`SELECT count(*)::int AS n FROM entitlements WHERE merchant_id = $1`, [s.merchantId])).rows[0].n).toBe(1);
  });

  it('webhook: sai khóa 401; tiền ra, sai tài khoản, không có mã, mã của hai shop thì không cộng', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    const ca = (await wallet(a)).topupCode;
    const cb = (await wallet(b)).topupCode;
    const send = (key: string | null) => {
      const r = http.post('/v1/public/webhooks/sepay-platform');
      if (key) r.set('authorization', `Apikey ${key}`);
      return r.send({ id: 5, transactionDate: '2026-12-06 10:00:00', accountNumber: TEST_PLATFORM_BANK.accountNumber, content: ca, transferType: 'in', transferAmount: 100000 });
    };
    await send(null).expect(401);
    await send('sai-khoa').expect(401);
    await platformTransfer(http, { content: ca, amount: 100000, transferType: 'out' }).expect(200);
    await platformTransfer(http, { content: ca, amount: 100000, accountNumber: '1111122222' }).expect(200);
    await platformTransfer(http, { content: 'chuyen tien', amount: 100000 }).expect(200);
    await platformTransfer(http, { content: `${ca} ${cb}`, amount: 100000 }).expect(200);
    expect((await wallet(a)).balance).toBe(0);
    expect((await wallet(b)).balance).toBe(0);
    const reviews = (await admin('SELECT review FROM platform_bank_transactions ORDER BY received_at')).rows.map((r) => r.review);
    expect(reviews).toEqual(['OTHER_ACCOUNT', 'UNMATCHED', 'AMBIGUOUS']);
  });

  it('chỉ OWNER/ADMIN xem ví; chéo tenant: không thấy ví, sổ cái, giao dịch của shop khác', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    const staff = await registerShop(http);
    await addMember(a.merchantId, staff.userId, 'STAFF');
    await http.get('/v1/manage/wallet').set({ ...staff.h, 'x-merchant-id': a.merchantId }).expect(403);
    await http.get('/v1/manage/wallet').expect(401);
    await topUp(http, a, 100000);
    expect((await wallet(b)).ledger).toEqual([]);
    const c = await appRoleClient();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [b.merchantId]);
      expect((await c.query('SELECT merchant_id FROM wallets')).rows.map((r) => r.merchant_id)).toEqual([b.merchantId]);
      expect((await c.query('SELECT 1 FROM credit_ledger')).rowCount).toBe(0);
      expect((await c.query('SELECT 1 FROM platform_bank_transactions')).rowCount).toBe(0);
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
  });

  it('sổ cái bất biến; role ứng dụng không tự cộng tiền, kể cả gọi thẳng hàm nạp mà không có khóa', async () => {
    const s = await registerShop(http);
    await topUp(http, s, 100000);
    await expect(admin('UPDATE credit_ledger SET delta = 999999')).rejects.toThrow(/append-only/);
    await expect(admin('DELETE FROM credit_ledger')).rejects.toThrow(/append-only/);
    const code = (await wallet(s)).topupCode;
    const c = await appRoleClient();
    try {
      await expect(c.query('UPDATE wallets SET balance = 10000000')).rejects.toThrow(/permission denied/);
      await expect(c.query(`INSERT INTO credit_ledger (merchant_id, delta, balance_after, kind, ref, note) VALUES ($1, 1, 1, 'adjust', 'x', 'x')`, [s.merchantId])).rejects.toThrow(/permission denied/);
      await expect(c.query(`SELECT wallet_post($1, 1000000, 'adjust', 'x', 'x')`, [s.merchantId])).rejects.toThrow(/permission denied/);
      await expect(c.query('SELECT 1 FROM platform_secrets')).rejects.toThrow(/permission denied/);
      await expect(
        c.query(`SELECT wallet_topup('doan-bua', 'x1', $1, $1, 5000000, $2, null, now(), ARRAY[$2], 10)`, [TEST_PLATFORM_BANK.accountNumber, code]),
      ).rejects.toThrow(/bad webhook key/);
    } finally {
      await c.end();
    }
    expect((await wallet(s)).balance).toBe(100);
  });

  it('nền tảng chưa cấu hình tài khoản: không hiện cách nạp, webhook từ chối', async () => {
    const off = await createTestApp({ wallet: false });
    try {
      const h = request(off.getHttpServer());
      const s = await registerShop(h);
      expect((await h.get('/v1/manage/wallet').set(s.h).expect(200)).body.topup).toBeNull();
      await platformTransfer(h, { content: 'x', amount: 1000 }).expect(401);
    } finally {
      await off.close();
    }
  });

  it('tách mã nạp từ nội dung chuyển khoản', () => {
    expect(extractTopupCodes(null, 'MBVCB.123.NAP0A1B2C3D4E.CT')).toEqual(['NAP0A1B2C3D4E']);
    expect(extractTopupCodes('nap 0a1b2 c3d4e')).toEqual(['NAP0A1B2C3D4E']);
    expect(extractTopupCodes('NAP123')).toEqual([]);
  });
});
