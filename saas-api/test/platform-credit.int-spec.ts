import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { adminSql, appRoleClient, createTestApp, registerShop, resetDb, setMerchantStatus, type Shop } from './helpers';
import { operator } from './platform-fixture';

describe('BR-A06 — điều chỉnh Credit', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let shop: Shop;
  let admin: Awaited<ReturnType<typeof operator>>;
  const limits = '/v1/platform/credit-limits';
  const path = () => '/v1/platform/shops/' + shop.merchantId;
  const data = (delta: number) => ({ delta, category: 'COMPENSATION', note: 'Bù gián đoạn', reason: 'Phiếu hỗ trợ 123', clientRef: randomUUID() });
  const post = (input: ReturnType<typeof data>, actor = admin) => http.post(path() + '/credit-adjustments').set(actor.h)
    .send({ ...input, password: actor.password, otp: actor.codes.shift() });
  const update = (actor: typeof admin, once: number, day: number, seenOnce = 1000, seenDay = 5000) =>
    http.put(limits).set(actor.h).send({ once, day, seenOnce, seenDay, reason: 'Đổi chính sách', password: actor.password, otp: actor.codes.shift() });

  async function direct(delta: number, id = shop.merchantId, ref = randomUUID()) {
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [admin.userId]);
      return (await c.query("SELECT platform_adjust_credit($1,$2,'OTHER','Bù lỗi','Hỗ trợ',$3) AS balance", [id, delta, ref])).rows[0].balance;
    } finally { await c.end(); }
  }

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  beforeEach(async () => {
    await resetDb();
    shop = await registerShop(http);
    admin = await operator(http);
  });
  afterAll(async () => { await app.close(); });
  afterEach(async () => {
    await adminSql('UPDATE platform_settings SET adjust_max_once=DEFAULT, adjust_max_day=DEFAULT');
    const mismatch = await adminSql(`SELECT w.merchant_id FROM wallets w WHERE
      balance <> coalesce((SELECT sum(delta) FROM credit_ledger l WHERE l.merchant_id=w.merchant_id),0)
      OR balance <> coalesce((SELECT balance_after FROM credit_ledger l WHERE l.merchant_id=w.merchant_id
        ORDER BY created_at DESC,id DESC LIMIT 1),0)`);
    expect(mismatch.rows).toEqual([]);
  });

  it('xác nhận lại trước khi ghi, kể cả khi đổi hạn mức', async () => {
    const owner = await operator(http, 'SUPER', 'own@example.com');
    for (const bad of [{ password: 'wrong' }, { otp: '' }, { otp: 'aaaa-aaaa' }, { reason: ' ' }]) {
      await http.post(path() + '/credit-adjustments').set(admin.h)
        .send({ ...data(10), password: admin.password, otp: admin.codes[0], ...bad }).expect(400);
      await http.put(limits).set(owner.h).send({ once: 0, day: 0, seenOnce: 1000, seenDay: 5000,
        reason: 'Đổi mức', password: owner.password, otp: owner.codes[0], ...bad }).expect(400);
    }
    await update(admin, 1, 2).expect(403);
    await update(owner, 2, 1).expect(400);
    await post({ ...data(1), note: '  ' }).expect(400);
    await post({ ...data(1), category: 'TOPUP' }).expect(400);
    await post(data(0)).expect(400);
    await expect(direct(0)).rejects.toMatchObject({ code: '22023' });
    expect((await adminSql('SELECT 1 FROM credit_ledger')).rows).toEqual([]);
  });

  it('mở ví khi cần, cộng trừ cả khi tạm ngưng, về 0 nhưng không âm, từ chối cửa hàng đã xóa', async () => {
    expect((await adminSql('SELECT 1 FROM wallets WHERE merchant_id=$1', [shop.merchantId])).rowCount).toBe(0);
    await setMerchantStatus(shop.merchantId, 'suspended');
    await post(data(1000)).expect(200, { balance: 1000 });
    await post(data(-1000)).expect(200, { balance: 0 });
    expect((await post(data(-1)).expect(409)).body.code).toBe('INSUFFICIENT_CREDIT');
    expect((await http.get(limits).set(admin.h).expect(200)).body).toEqual({ once: 1000, day: 5000, usedToday: 2000, unlimited: false });
    await adminSql("UPDATE merchants SET status='deleted',deleted_at=now() WHERE id=$1", [shop.merchantId]);
    await post(data(1)).expect(404);
  });

  it('Chủ nền tảng đổi ngay, không ghi đè màn hình cũ, đặt 0 chỉ chặn Admin', async () => {
    const owner = await operator(http, 'SUPER', 'own@example.com');
    await update(owner, 10, 20).expect(200);
    expect((await update(owner, 1, 2).expect(409)).body.code).toBe('CREDIT_LIMITS_CHANGED');
    expect((await post(data(11)).expect(422)).body.code).toBe('CREDIT_ONCE_LIMIT');
    await post(data(10)).expect(200);
    await update(owner, 0, 20, 10, 20).expect(200);
    await expect(direct(1)).rejects.toMatchObject({ code: 'CR004' });
    await post(data(1000000), owner).expect(200, { balance: 1000010 });
    await post(data(-1000001), owner).expect(422);
    expect((await http.get(limits).set(owner.h).expect(200)).body).toMatchObject({ unlimited: true, usedToday: 1000000 });
    const log = await adminSql("SELECT before,after FROM platform_audit_log WHERE actor_id=$1 AND action='credit.limits' ORDER BY created_at", [owner.userId]);
    expect(log.rows).toEqual([
      { before: { once: 1000, day: 5000 }, after: { once: 10, day: 20 } },
      { before: { once: 10, day: 20 }, after: { once: 0, day: 20 } },
    ]);
  });

  it('lỗi ghi nhật ký thì hoàn tác cả số dư và sổ cái', async () => {
    await direct(50);
    await adminSql("ALTER TABLE platform_audit_log ADD CONSTRAINT fail_adjust CHECK (action <> 'credit.adjust') NOT VALID");
    try {
      await expect(direct(-20)).rejects.toMatchObject({ code: '23514' });
    } finally {
      await adminSql('ALTER TABLE platform_audit_log DROP CONSTRAINT fail_adjust');
    }
    expect((await adminSql('SELECT balance FROM wallets WHERE merchant_id=$1', [shop.merchantId])).rows[0].balance).toBe('50');
    expect((await adminSql('SELECT 1 FROM credit_ledger')).rowCount).toBe(1);
  });

  it('hai ví cùng người làm không thể vượt hạn mức ngày khi chạy song song', async () => {
    const other = await registerShop(http);
    await adminSql('UPDATE platform_settings SET adjust_max_once=100,adjust_max_day=150');
    const results = await Promise.allSettled([direct(100), direct(100, other.merchantId)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'CR005', detail: '50' } });
    expect((await post(data(51)).expect(422)).body).toMatchObject({ code: 'CREDIT_DAY_LIMIT', remaining: 50 });
    const second = await operator(http, 'ADMIN', 'second@example.com');
    await post(data(100), second).expect(200);
    await post(data(-50)).expect(200);
    await expect(direct(1)).rejects.toMatchObject({ code: 'CR005', detail: '0' });
  });

  it('gửi trùng song song chỉ ghi một lần, trả số dư cũ dù hết hạn mức', async () => {
    await adminSql('UPDATE platform_settings SET adjust_max_once=100,adjust_max_day=150');
    const input = data(100);
    const both = await Promise.all([post(input), post(input)]);
    for (const r of both) expect([r.status, r.body]).toEqual([200, { balance: 100 }]);
    await post(data(-50)).expect(200, { balance: 50 });
    await post(input).expect(200, { balance: 100 });
    expect((await post({ ...input, reason: 'Lý do khác' }).expect(409)).body.code).toBe('CREDIT_REF_CONFLICT');
    await post({ ...input, note: 'Ghi chú khác' }).expect(409);
    await post(input, await operator(http, 'SUPER', 'own@example.com')).expect(409);
    const log = await adminSql("SELECT actor_id,reason,before,after FROM platform_audit_log WHERE action='credit.adjust' AND target_id=$1", [input.clientRef]);
    expect(log.rows).toEqual([{ actor_id: admin.userId, reason: input.reason, before: { balance: 0 },
      after: { balance: 100, delta: 100, category: input.category, note: input.note } }]);
    expect((await adminSql('SELECT count(*)::int AS n FROM credit_ledger')).rows[0].n).toBe(2);
  });

  it('cùng mã, khác số tiền song song thì chỉ một lần thành công', async () => {
    const ref = randomUUID();
    const both = await Promise.allSettled([direct(1, shop.merchantId, ref), direct(2, shop.merchantId, ref)]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(both.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'CR003' } });
  });

  it('tính lại hạn mức đúng 0 giờ Việt Nam', async () => {
    await adminSql(`INSERT INTO platform_audit_log(created_at,actor_id,actor_email,actor_role,action,target_type,target_id,
      target_label,merchant_id,after,reason,ip)
      SELECT date_trunc('day',now(),'Asia/Ho_Chi_Minh') + diff, $1,$2,'ADMIN','credit.adjust','credit_adjustment',
        gen_random_uuid(),'Luna Spa',$3,jsonb_build_object('delta',d),'Đối chiếu','local'
        FROM (VALUES (interval '-1 microsecond',5000),(interval '0',-100)) v(diff,d)`, [admin.userId, admin.email, shop.merchantId]);
    expect((await http.get(limits).set(admin.h).expect(200)).body.usedToday).toBe(100);
    await post(data(1000)).expect(200);
    expect((await http.get(limits).set(admin.h).expect(200)).body.usedToday).toBe(1100);
  });

  it('không tạo hóa đơn, không tính nạp, không mua đơn chờ và không lộ lý do nội bộ', async () => {
    await http.post('/v1/manage/addons/storage-5gb/orders').set(shop.h).send({ priceCredit: 299 }).expect(201);
    const input = data(500);
    await post(input).expect(200);
    const wallet = await http.get('/v1/manage/wallet').set(shop.h).expect(200);
    const ledger = await http.get(path() + '/ledger?page=2&size=20').set(admin.h).expect(200);
    expect(ledger.body).toMatchObject({ page: 1, size: 20, total: 1, items: [{ kind: 'adjust', delta: 500, balanceAfter: 500, note: input.note }] });
    const entry = ledger.body.items[0];
    expect(wallet.body.ledger).toEqual([{ ...entry, createdAt: new Date(entry.createdAt).toISOString() }]);
    for (const r of [wallet, ledger]) {
      expect(r.text).not.toContain(input.reason);
      expect(r.text).not.toContain(input.clientRef);
      expect(r.text).not.toContain(shop.email);
    }
    expect((await adminSql('SELECT status,granted_until FROM addon_orders')).rows).toEqual([{ status: 'pending', granted_until: null }]);
    for (const table of ['invoices', 'platform_bank_transactions']) expect((await adminSql('SELECT 1 FROM ' + table)).rows).toEqual([]);
  });
});
