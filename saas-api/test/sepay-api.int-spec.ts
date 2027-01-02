import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { SepayAccess } from '../src/payments/sepay-access';
import { SepayChecker } from '../src/payments/sepay-checker';
import { vnTime } from '../src/payments/sepay-api';
import { syncPlatformSecrets } from '../src/wallet/platform-secrets';
import { addMember, adminSql, appRoleClient, createTestApp, publishDraft, registerShop, resetDb, waitForLocked, type Shop, TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK } from './helpers';
import { operator } from './platform-fixture';

jest.setTimeout(30000);
const account = '/v1/manage/payments/account';
const path = account + '/sepay-api';
const platform = '/v1/platform/bank-accounts';
const token = 'test-sepay-api-private';
const main = '12345678';
const serverIps = ['192.0.2.10', '2001:db8::1'];
const start = Date.parse('2026-02-18T02:00:00Z');
const minute = 60000;
const transfer = (content: string, patch: object = {}) => ({
  id: randomUUID(), transaction_date: vnTime(new Date(start + minute)), transfer_type: 'in', amount_in: 10000,
  account_number: main, va: null as string | null, transaction_content: content, reference_number: 'ref', code: null as string | null, ...patch,
});
type Row = ReturnType<typeof transfer>;

describe('S44 — tìm lại khoản SePay bỏ sót', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let now = start;
  let pages: Row[][];
  let accounts: string[];
  const failures = new Map<string, number>();
  const seen: number[] = [];
  const send: typeof fetch = async (url, options) => {
    const u = new URL(String(url));
    const page = Number(u.searchParams.get('page'));
    const isBank = u.pathname.endsWith('/bank-accounts');
    const status = failures.get(new Headers(options?.headers).get('Authorization')!);
    if (status) return new Response(null, { status, headers: { 'Retry-After': '3600' } });
    if (!isBank) seen.push(page);
    const last = isBank ? 1 : pages.length;
    return Response.json({ status: 'success', data: isBank ? accounts.map(account_number => ({ account_number })) : pages[page - 1],
      meta: { pagination: { current_page: page, last_page: last, has_more: page < last } } });
  };
  const clear = async () => {
    await adminSql("TRUNCATE platform_sepay_api, platform_bank_accounts, platform_retired_keys; DELETE FROM platform_secrets WHERE name='sepay_platform_api'");
    await syncPlatformSecrets(TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK.webhookKey);
  };
  beforeAll(async () => {
    app = await createTestApp({ gateways: { serverIps, now: () => new Date(now), fetch: send, sepayIntervalMs: 0 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => { await clear(); await app.close(); });
  beforeEach(async () => {
    await resetDb();
    await clear();
    app.get(SepayAccess).api.blockedUntil = 0;
    now = start;
    failures.clear();
    seen.length = 0;
    pages = [[]];
    accounts = [main, TEST_PLATFORM_BANK.accountNumber];
  });
  const save = (s: Shop, number = main) => http.put(account).set(s.h).send({
    bankCode: 'MBBank', accountNumber: number, accountName: 'SHOP', password: s.password, vaNumber: 'VA001',
  }).expect(200);
  const status = async (s: Shop) => (await http.get(account).set(s.h).expect(200)).body.autoCheck;
  const list = async (s: Shop) => (await http.get('/v1/manage/payments/transactions').set(s.h).expect(200)).body.items;
  const run = async () => { now += 16 * minute; await app.get(SepayChecker).run(); };
  async function setup(secret = token) {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    const key = (await save(s)).body.webhookKey;
    const put = await http.put(path).set(s.h).send({ token: secret, password: s.password }).expect(200);
    expect(put.text).not.toContain(secret);
    expect(await status(s)).toEqual({ on: true, state: 'waiting' });
    return { ...s, key };
  }
  it('trả IP cho hai trang và chỉ cách sửa khi IP bị chặn', async () => {
    const s = await registerShop(http);
    await save(s);
    const a = await operator(http, 'SUPER');
    expect((await http.get(account).set(s.h)).body.serverIps).toEqual(serverIps);
    expect((await http.get(platform).set(a.h)).body.serverIps).toEqual(serverIps);
    failures.set('Bearer ' + token, 403);
    const r = await http.put(path).set(s.h).send({ token, password: s.password }).expect(400);
    expect(r.body.message).toContain(serverIps.join(', '));
  });

  it('HMAC ký đúng byte, không lùi về API Key, tách shop và xoay khóa cũ', async () => {
    const s = await registerShop(http);
    const b = await registerShop(http);
    const { webhookKey: key } = (await save(s)).body;
    await save(b);
    const get = async () => (await http.get(account).set(s.h).expect(200)).body;
    const raw = '{ "z":"\\u1ea1", "id":42, "transactionDate":"2026-02-18 09:01:00", "transferAmount":1000, "transferType":"in", "accountNumber":"12345678" }';
    const post = (shop = s) => http.post('/v1/public/webhooks/sepay').query({ merchantId: shop.merchantId }).type('json');
    const sign = (secret: string, shop = s, delta = 0) => {
      const t = String(now / 1000 + delta);
      return post(shop).set('X-SePay-Timestamp', t)
        .set('X-SePay-Signature', 'sha256=' + createHmac('sha256', secret).update(t + '.' + raw).digest('hex'));
    };
    const { webhook_key_enc: sealed } = (await adminSql('SELECT webhook_key_enc FROM payment_accounts WHERE merchant_id=$1', [s.merchantId])).rows[0];
    expect(sealed).toBeTruthy();
    const view = await get();
    expect(view.hmacReady).toBe(true);
    for (const secret of [key, sealed]) expect(JSON.stringify(view)).not.toContain(secret);
    await sign(key, b).send(raw).expect(401);
    await sign(key).set('Authorization', 'Apikey ' + key).send(raw.replace('1000', '2000')).expect(401);
    await post().set('X-SePay-Signature', 'sha256=' + '0'.repeat(64)).send({}).expect(401);
    for (const delta of [-301, 301]) await sign(key, s, delta).send(raw).expect(401);
    expect((await get()).sepay.error).toBe('BAD_KEY');
    expect(await list(s)).toHaveLength(0);
    for (const delta of [-300, 300]) await sign(key, s, delta).send(raw).expect(200);
    expect(await list(s)).toHaveLength(1);
    await adminSql('UPDATE payment_accounts SET webhook_key_enc=NULL WHERE merchant_id=$1', [s.merchantId]);
    await sign(key).send(raw).expect(401);
    expect(await get()).toMatchObject({ hmacReady: false, sepay: { error: 'NEED_NEW_KEY' } });
    await post().set('Authorization', 'Apikey ' + key).send(raw).expect(200);
    const next = (await http.post(account + '/webhook-key').set(s.h).send({ password: s.password }).expect(200)).body.webhookKey;
    expect((await get()).hmacReady).toBe(true);
    await sign(key).send(raw).expect(401);
    await sign(next).send(raw).expect(200);
  });

  async function order(s: Shop, price = 10000) {
    const product = (await http.post('/v1/manage/content/product').set(s.h).send({ title: 'SP', data: { price } }).expect(201)).body;
    const clientRef = randomUUID();
    const r = await http.post('/v1/public/orders').query({ merchantId: s.merchantId }).send({
      clientRef, items: [{ productId: product.id, quantity: 1 }], customer: { name: 'An', phone: '0912345678', address: '12 Lê Lợi' },
      expectedTotal: price, paymentMethod: 'bank',
    }).expect(201);
    return transfer(r.body.transfer.content);
  }
  const hook = (s: Shop & { key: string }, r: Row, id = 1) => http.post('/v1/public/webhooks/sepay')
    .query({ merchantId: s.merchantId }).set('authorization', 'Apikey ' + s.key).send({
      id, transactionDate: r.transaction_date, accountNumber: r.account_number, subAccount: r.va, content: r.transaction_content,
      referenceCode: r.reference_number, code: r.code, transferType: 'in', transferAmount: r.amount_in,
    });

  it.each(['webhook', 'api', 'song song'])('%s trước, gửi lại vẫn chỉ cộng một lần', async mode => {
    const s = await setup();
    const row = await order(s);
    pages = [[row]];
    const deliver = () => hook(s, row).expect(200, { success: true });
    if (mode === 'song song') {
      // Buộc cả hai đường tới khóa trước khi một bên được ghi.
      const c = await appRoleClient();
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(44,hashtext($1))', [s.merchantId]);
      const both = Promise.all([run(), deliver()]);
      try { await waitForLocked(2); } finally { await c.query('COMMIT'); await c.end(); await both; }
    } else {
      if (mode === 'webhook') await deliver();
      await run();
    }
    await deliver();
    await deliver();
    await run();
    expect(await list(s)).toHaveLength(1);
    expect((await adminSql('SELECT provider_txn_id,api_txn_id,confirmed FROM bank_transactions')).rows)
      .toEqual([{ provider_txn_id: '1', api_txn_id: row.id, confirmed: true }]);
    expect((await status(s)).state).toBe('ok');
  });

  it('cùng số tiền, giờ và tham chiếu nhưng khác mã đơn vẫn cộng từng đơn', async () => {
    const s = await setup();
    const a = await order(s);
    const b = await order(s);
    await hook(s, a).expect(200, { success: true });
    pages = [[b, a]];
    await run();
    const items = await list(s);
    expect(items).toHaveLength(2);
    expect(items.map((r: any) => r.backfilled).sort()).toEqual([false, true]);
    expect(new Set(items.map((r: any) => r.orderCode)).size).toBe(2);
    await hook(s, b, 2).expect(200, { success: true });
    expect(await list(s)).toHaveLength(2);
  });

  it('cùng giây khác đơn, cùng đơn khác giờ, ưu tiên đúng nội dung trên trang sau dù trùng tham chiếu', async () => {
    const s = await setup();
    const a = await order(s, 20000);
    const b = await order(s);
    const earlier = transfer(a.transaction_content + ' lan 1');
    const later = { ...a, transaction_date: vnTime(new Date(start + 2 * minute)) };
    await hook(s, later).expect(200, { success: false });
    pages = [[earlier, b], [later]];
    await run();
    expect(await list(s)).toHaveLength(3);
    expect((await adminSql("SELECT api_txn_id FROM bank_transactions WHERE provider_txn_id='1'")).rows[0].api_txn_id).toBe(later.id);
    expect((await adminSql('SELECT count(*)::int n FROM orders WHERE paid_amount=total')).rows[0].n).toBe(2);
    await hook(s, later).expect(200, { success: false });
  });

  it('giữ mốc khi đổi khóa, ghép theo code dù nội dung khác và giờ lệch trong 24 giờ', async () => {
    const s = await setup();
    const a = await order(s);
    const row = { ...a, code: a.transaction_content, transaction_content: 'incoming' };
    await hook(s, row).expect(200, { success: true });
    await run();
    now += 30 * minute;
    await http.put(path).set(s.h).send({ password: s.password, token: 'replacement' }).expect(200);
    pages = [[{ ...row, transaction_date: vnTime(new Date(start + 3 * minute)), transaction_content: 'transfer' }]];
    await run();
    expect((await adminSql('SELECT api_txn_id,backfilled FROM bank_transactions')).rows).toEqual([{ api_txn_id: a.id, backfilled: false }]);
  });

  it('nhận VA, giữ tài khoản cũ, loại khoản trước khi nối và số chưa khai', async () => {
    const s = await setup();
    const old = await order(s);
    accounts = ['87654321'];
    await save(s, accounts[0]);
    const va = { ...await order(s), account_number: '99999999', va: 'va001' };
    pages = [[old, va, transfer('other', { account_number: '99999999' }), transfer('before', { transaction_date: vnTime(new Date(start - minute)) })]];
    await run();
    expect(await list(s)).toEqual([expect.objectContaining({ backfilled: true }), expect.objectContaining({ backfilled: true })]);
    await hook(s, { ...va, account_number: 'VA001', va: null }).expect(200, { success: true });
    expect(await list(s)).toHaveLength(2);
  });

  it('20 trang một lượt, trang 21 không bị kẹt khi trùng giây', async () => {
    const s = await setup();
    pages = Array.from({ length: 21 }, (_, i) => [transfer(String(i))]);
    await run();
    expect(seen).toHaveLength(20);
    expect((await adminSql('SELECT checked_until FROM sepay_api')).rows[0].checked_until).toEqual(new Date(start + minute));
    await run();
    expect(seen.at(-1)).toBe(21);
    expect(await list(s)).toHaveLength(21);
  });

  it('chặn sửa chéo shop, ADMIN, STAFF, sai mật khẩu, khóa không thấy số chính', async () => {
    const s = await setup();
    for (const role of ['ADMIN', 'STAFF'] as const) {
      const other = await registerShop(http);
      await http.put(path).set(other.h).send({ token, password: other.password }).expect(404);
      const h = { ...other.h, 'x-merchant-id': s.merchantId };
      await http.delete(path).set(h).send({ password: other.password }).expect(403);
      await addMember(s.merchantId, other.userId, role);
      await http.put(path).set(h).send({ token, password: other.password }).expect(403);
      await http.delete(path).set(h).send({ password: other.password }).expect(403);
    }
    await http.delete(path).set(s.h).send({ password: 'wrong' }).expect(400);
    accounts = ['VA001'];
    expect((await http.put(path).set(s.h).send({ token, password: s.password }).expect(400)).body.code).toBe('SEPAY_ACCOUNT_MISSING');
    expect((await http.get(account).set(s.h)).text).not.toContain(token);
    await http.delete(path).set(s.h).send({ password: s.password }).expect(200);
    expect(await status(s)).toEqual({ on: false });
  });

  it.each([[401, 'BAD_TOKEN'], [403, 'IP_BLOCKED'], [500, 'UNREACHABLE']] as const)('%i không làm dừng shop khác', async (code, error) => {
    const a = await setup();
    const b = await setup('another-token');
    failures.set('Bearer ' + token, code);
    pages = [[transfer('incoming')]];
    await run();
    expect(await status(a)).toMatchObject({ state: 'error', error });
    expect(await list(a)).toEqual([]);
    expect(await list(b)).toHaveLength(1);
    const next = (await adminSql('SELECT next_run_at FROM sepay_api WHERE merchant_id=$1', [a.merchantId])).rows[0].next_run_at;
    expect(+next - now).toBe((code === 500 ? 15 : 360) * minute);
  });

  it('nền tảng dùng env, xác thực hai lớp, bù Credit một lần và không lộ khóa', async () => {
    const admin = await operator(http, 'ADMIN', 'ordinary@example.com');
    await http.put(platform + '/sepay-api').set(admin.h).send({ token }).expect(403);
    await http.delete(platform + '/sepay-api').set(admin.h).send({}).expect(403);
    const owner = await operator(http, 'SUPER');
    const s = await registerShop(http);
    const wallet = async () => (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    const content = (await wallet()).topupCode;
    const url = platform + '/sepay-api';
    await http.put(url).set(owner.h).send({ password: owner.password, token }).expect(400);
    const put = await http.put(url).set(owner.h).send({ password: owner.password, otp: owner.codes.shift(), token }).expect(200);
    expect(put.text).not.toContain(token);
    await syncPlatformSecrets(TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK.webhookKey);
    const r = transfer(content, { account_number: TEST_PLATFORM_BANK.accountNumber });
    pages = [[r, transfer(content)]];
    await run();
    expect((await wallet()).balance).toBe(10);
    for (let n = 0; n < 2; n++) await http.post('/v1/public/webhooks/sepay-platform').set('authorization', 'Apikey ' + TEST_PLATFORM_BANK.webhookKey)
      .send({ id: 45, transactionDate: r.transaction_date, accountNumber: r.account_number, content, transferType: 'in', transferAmount: 10000 })
      .expect(200, { success: true });
    expect((await wallet()).ledger).toHaveLength(1);
    expect((await adminSql('SELECT * FROM platform_bank_transactions')).rows).toHaveLength(1);
    expect((await http.get(platform).set(owner.h).expect(200)).text).not.toContain(token);
    const c = await appRoleClient();
    try {
      await expect(c.query("SELECT wallet_backfill('wrong','id','1234','1234',10000,'',NULL,now(),'{}',10,NULL,false)")).rejects.toMatchObject({ code: '28000' });
      await expect(c.query("SELECT wallet_topup_core('id','1234','1234',10000,'',NULL,now(),'{}',10,false,NULL,now(),NULL,false)")).rejects.toMatchObject({ code: '42501' });
      await expect(c.query('SELECT * FROM platform_sepay_api')).rejects.toMatchObject({ code: '42501' });
    } finally { await c.end(); }
    await http.delete(url).set(owner.h).send({ password: owner.password, otp: owner.codes.shift() }).expect(200);
    const audit = (await adminSql("SELECT * FROM platform_audit_log WHERE actor_id=$1 AND target_label='SePay API'", [owner.userId])).rows;
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toContain(token);
  });

  it('không mở được khóa thì yêu cầu nhập lại, không gọi SePay', async () => {
    const s = await setup();
    await adminSql("UPDATE sepay_api SET token_enc='broken'");
    await run();
    expect(await status(s)).toMatchObject({ state: 'error', error: 'BAD_TOKEN' });
    expect(seen).toEqual([]);
  });

  it('429 dừng cả lượt và chờ Retry-After', async () => {
    const a = await setup();
    now += minute;
    const b = await setup('another-token');
    failures.set('Bearer ' + token, 429);
    await run();
    expect(await status(a)).toMatchObject({ error: 'RATE_LIMITED' });
    await run();
    expect(await status(b)).toEqual({ on: true, state: 'waiting' });
    now += 60 * minute;
    failures.clear();
    await run();
    expect(await status(b)).toMatchObject({ state: 'ok' });
  });
});
