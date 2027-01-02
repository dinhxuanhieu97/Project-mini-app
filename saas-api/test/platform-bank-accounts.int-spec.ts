import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { hashWebhookKey } from '../src/payments/sepay';
import { syncPlatformSecrets } from '../src/wallet/platform-secrets';
import { adminSql, appRoleClient, createTestApp, registerShop, resetDb, TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK, TEST_PUBLIC_URL } from './helpers';
import { operator } from './platform-fixture';

describe('S590 — tài khoản nạp Credit', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const mailer = new CapturingMailSender();
  const path = '/v1/platform/bank-accounts';
  const bank = { bankCode: 'MBBank', accountNumber: '12345678', accountName: 'CONG TY A', vaNumber: 'VA12345' };
  const first = 'sepay-private-key-one';
  const second = 'sepay-private-key-two';
  const restore = async () => {
    await adminSql('TRUNCATE platform_bank_accounts, platform_retired_keys');
    await adminSql("UPDATE platform_sepay_status SET last_ok_at=null, last_error_at=null, last_error=null, error_times='{}'");
    await syncPlatformSecrets(TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK.webhookKey);
  };

  beforeAll(async () => {
    app = await createTestApp({ mailer, platformSmtp: true });
    http = request(app.getHttpServer());
  });
  beforeEach(async () => { await resetDb(); await restore(); });
  afterAll(async () => { await restore(); await app.close(); });

  it('chặn ADMIN, phiên Portal và truy cập trực tiếp của saas_app', async () => {
    const admin = await operator(http);
    const shop = await registerShop(http);
    for (const h of [admin.h, shop.h]) {
      await http.get(path).set(h).expect(403);
      await http.post(path).set(h).send(bank).expect(403);
      await http.put(path + '/env').set(h).send(bank).expect(403);
      await http.post(path + '/env/disable').set(h).expect(403);
    }
    const c = await appRoleClient();
    try {
      await expect(c.query('SELECT * FROM platform_sepay_status')).rejects.toMatchObject({ code: '42501' });
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [admin.userId]);
      await expect(c.query('SELECT platform_read_sepay()')).rejects.toMatchObject({ code: '42501' });
      await expect(c.query('SELECT * FROM platform_bank_accounts')).rejects.toMatchObject({ code: '42501' });
      await expect(c.query('SELECT * FROM platform_retired_keys')).rejects.toMatchObject({ code: '42501' });
      await expect(c.query('SELECT platform_pending_orders()')).rejects.toMatchObject({ code: '42501' });
      await expect(c.query('SELECT * FROM platform_banks()')).rejects.toMatchObject({ code: '42501' });
    } finally { await c.end(); }
  });

  it('S617, S618: trạng thái theo tài khoản, kết quả theo giao dịch dù đổi khóa', async () => {
    const a = await operator(http, 'SUPER');
    const shop = await registerShop(http);
    const { topupCode } = (await http.get('/v1/manage/wallet').set(shop.h).expect(200)).body;
    const read = async () => (await http.get(path).set(a.h).expect(200)).body;
    const status = async () => (await read()).sepay;
    const url = '/v1/public/webhooks/sepay-platform';
    const send = (key: string, id: number, patch: object = {}) => http.post(url).set('authorization', 'Apikey ' + key)
      .send({ id, transactionDate: '2026-12-06 10:00:00', accountNumber: bank.accountNumber, transferType: 'in', transferAmount: 20000, content: topupCode, ...patch });
    const edit = async (webhookKey: string) => http.put(path + '/' + (await read()).items[0].id).set(a.h)
      .send({ ...bank, webhookKey, password: a.password, otp: a.codes.shift(), reason: 'Đổi khóa' }).expect(200);
    expect((await read()).webhookUrl).toBe(TEST_PUBLIC_URL + url);
    await http.post(url).send({}).expect(401);
    await http.post(url).set('authorization', 'Bearer wrong').send({}).expect(401);
    expect(await status()).toEqual({ state: 'waiting' });
    await send('wrong', 1).expect(401);
    const bad = await status();
    expect(bad).toEqual({ state: 'error', error: 'BAD_KEY', at: expect.any(String) });
    await send('wrong', 1).expect(401);
    expect(await status()).toEqual(bad);
    await send(TEST_PLATFORM_BANK.webhookKey, 1, { transferType: 'out', accountNumber: TEST_PLATFORM_BANK.accountNumber }).expect(200, { success: false });
    expect(await status()).toMatchObject({ state: 'ok' });
    await edit(first);
    expect(await status()).toEqual({ state: 'waiting' });
    await send('wrong', 1).expect(401);
    expect(await status()).toMatchObject({ error: 'BAD_KEY' });
    await send(first, 1, { transferAmount: -1 }).expect(400);
    expect(await status()).toMatchObject({ error: 'BAD_DATA' });
    await send(first, 1, { accountNumber: '99998888' }).expect(200, { success: false });
    expect(await status()).toMatchObject({ error: 'OTHER_ACCOUNT' });
    await send(first, 2, { transferType: 'out', accountNumber: bank.vaNumber }).expect(200, { success: false });
    expect(await status()).toMatchObject({ state: 'ok' });
    const replay = async () => {
      await send(first, 3).expect(200, { success: true });
      await send(first, 4, { content: 'sai ma' }).expect(200, { success: false });
      await send(first, 5, { transferAmount: 999 }).expect(200, { success: false });
    };
    await replay();
    await replay();
    await edit(second);
    expect(await status()).toEqual({ state: 'waiting' });
    await replay();
    expect(await status()).toMatchObject({ error: 'OLD_KEY' });
    await send(first, 6).expect(200, { success: false });
    await send(second, 6).expect(200, { success: false });
    await send(first, 6).expect(200, { success: false });
    await send(second, 7, { accountNumber: '99998888' }).expect(200, { success: false });
    expect(await status()).toMatchObject({ state: 'ok' });
    await adminSql("UPDATE platform_bank_transactions SET confirmed = NULL WHERE provider_txn_id = '4'");
    await send(second, 4, { content: 'sai ma' }).expect(200, { success: true });
    expect((await http.get('/v1/manage/wallet').set(shop.h)).body.balance).toBe(20);
  });

  it('sai mật khẩu, thiếu lý do, thiếu hoặc sai mã đều không ghi', async () => {
    const a = await operator(http, 'SUPER');
    const input = { ...bank, currentId: 'env', webhookKey: first, password: a.password, otp: a.codes[0], reason: 'Đổi ngân hàng' };
    for (const wrong of [{ password: 'wrong' }, { reason: ' ' }, { otp: '' }, { otp: 'aaaa-aaaa' }]) {
      const r = await http.post(path).set(a.h).send({ ...input, ...wrong }).expect(400);
      expect(r.text).not.toContain(first);
    }
    expect((await adminSql('SELECT * FROM platform_bank_accounts')).rows).toEqual([]);
    expect((await adminSql("SELECT 1 FROM platform_audit_log WHERE actor_id=$1 AND target_type='bank'", [a.userId])).rows).toEqual([]);
  });

  it.each(['edit', 'disable'])('thao tác trực tiếp với tài khoản env — %s', async (action) => {
    const a = await operator(http, 'SUPER');
    const shop = await registerShop(http);
    const input = { password: a.password, otp: a.codes.shift(), reason: 'Chuyển cấu hình sang quản trị' };
    if (action === 'edit') {
      await http.put(path + '/env').set(a.h).send({ ...bank, ...input }).expect(200);
    } else {
      await http.post(path + '/env/disable').set(a.h).send(input).expect(200);
    }
    await syncPlatformSecrets(TEST_DB_ADMIN_URL, second);
    const wallet = (await http.get('/v1/manage/wallet').set(shop.h).expect(200)).body;
    const transfer = http.post('/v1/public/webhooks/sepay-platform').set('authorization', 'Apikey ' + TEST_PLATFORM_BANK.webhookKey)
      .send({ id: 88, transactionDate: '2026-12-06 10:00:00', accountNumber: bank.accountNumber, transferType: 'in', transferAmount: 20000, content: wallet.topupCode });
    if (action === 'edit') {
      expect(wallet.topup.accountNumber).toBe(bank.vaNumber);
      await transfer.expect(200);
    } else {
      expect(wallet.topup).toBeNull();
      await transfer.expect(200, { success: false });
      expect((await http.get(path).set(a.h).expect(200)).body.sepay).toEqual({ state: 'waiting' });
      expect((await adminSql('SELECT review, merchant_id FROM platform_bank_transactions')).rows).toEqual([{ review: 'OTHER_ACCOUNT', merchant_id: null }]);
    }
  });

  it('S592: chỉ đếm đơn còn chờ tiền và chưa hết hạn', async () => {
    const a = await operator(http, 'SUPER');
    const shop = await registerShop(http);
    const count = async () => (await http.get(path).set(a.h).expect(200)).body.pendingOrders;
    expect(await count()).toBe(0);
    await http.post('/v1/manage/addons/storage-5gb/orders').set(shop.h).send({ priceCredit: 299 }).expect(201);
    expect(await count()).toBe(1);
    await adminSql("UPDATE addon_orders SET expires_at=now() - interval '1 second'");
    expect(await count()).toBe(0);
  });

  it('S592: wallet_topup 10 tham số vẫn nhận khóa cũ nhưng không cộng ví', async () => {
    const a = await operator(http, 'SUPER');
    const shop = await registerShop(http);
    const { topupCode } = (await http.get('/v1/manage/wallet').set(shop.h).expect(200)).body;
    await http.post(path + '/env/disable').set(a.h).send({ password: a.password, otp: a.codes.shift(), reason: 'Ngừng nhận tiền' }).expect(200);
    const c = await appRoleClient();
    try {
      const send = () => c.query("SELECT wallet_topup($1,'old',$2,$2,20000,$3,null,now(),ARRAY[$3],10) AS status",
        [TEST_PLATFORM_BANK.webhookKey, TEST_PLATFORM_BANK.accountNumber, topupCode]);
      expect((await send()).rows[0].status).toBe('OTHER_ACCOUNT');
      expect((await send()).rows[0].status).toBe('duplicate');
      expect((await http.get('/v1/manage/wallet').set(shop.h).expect(200)).body.balance).toBe(0);
    } finally { await c.end(); }
  });

  it('HMAC từ env và quản trị, gửi lặp chỉ cộng một lần, khóa cũ chỉ để đối soát', async () => {
    const a = await operator(http, 'SUPER');
    const s = await registerShop(http);
    const wallet = async () => (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    const { topupCode } = await wallet();
    const read = async () => (await http.get(path).set(a.h).expect(200)).body;
    const edit = async (webhookKey: string) => http.put(path + '/' + (await read()).items[0].id).set(a.h)
      .send({ ...bank, webhookKey, password: a.password, otp: a.codes.shift(), reason: 'Đổi khóa' }).expect(200);
    const url = '/v1/public/webhooks/sepay-platform';
    const body = (id: number, accountNumber = bank.accountNumber) => JSON.stringify({
      id, transactionDate: '2026-12-06 10:00:00', accountNumber, transferType: 'in', transferAmount: 20000, content: topupCode,
    });
    const send = (key: string, raw: string) => {
      const t = String(Math.floor(Date.now() / 1000));
      return http.post(url).type('json').set('X-SePay-Timestamp', t)
        .set('X-SePay-Signature', 'sha256=' + createHmac('sha256', key).update(t + '.' + raw).digest('hex')).send(raw);
    };
    expect((await read()).hmacReady).toBe(true);
    await send(TEST_PLATFORM_BANK.webhookKey, body(1, TEST_PLATFORM_BANK.accountNumber)).expect(200, { success: true });
    const response = await edit(first);
    const view = await read();
    expect(view.hmacReady).toBe(true);
    const audit = (await adminSql("SELECT * FROM platform_audit_log WHERE actor_id=$1", [a.userId])).rows;
    const keys = (await adminSql('SELECT sealed FROM wallet_webhook_keys()')).rows;
    expect(keys).toHaveLength(2);
    for (const secret of [first, TEST_PLATFORM_BANK.webhookKey, ...keys.map(r => r.sealed)]) {
      expect(secret).toBeTruthy();
      expect(JSON.stringify([response.body, view, audit, await wallet()])).not.toContain(secret);
    }
    await http.post(url).set('Authorization', 'Apikey ' + first).set('X-SePay-Signature', 'bad').send({}).expect(401);
    expect((await read()).sepay.error).toBe('BAD_KEY');
    for (let i = 0; i < 2; i++) await send(first, body(2)).expect(200, { success: true });
    expect((await wallet()).balance).toBe(40);
    await edit(second);
    await send(first, body(3)).expect(200, { success: false });
    expect((await read()).sepay.error).toBe('OLD_KEY');
    await send(TEST_PLATFORM_BANK.webhookKey, body(4)).expect(200, { success: false });
    expect((await wallet()).balance).toBe(40);
    await adminSql("UPDATE platform_retired_keys SET expires_at=now() - interval '1 second'");
    await send(first, body(5)).expect(401);
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [a.userId]);
      await c.query("SELECT platform_change_bank('edit',$1,$2,$3,'Đổi khóa',NULL,true)",
        [(await read()).items[0].id, bank, hashWebhookKey(first)]);
    } finally { await c.end(); }
    await send(first, body(6)).expect(401);
    expect(await read()).toMatchObject({ hmacReady: false, sepay: { error: 'NEED_NEW_KEY' } });
    await http.post(url).type('json').set('Authorization', 'Apikey ' + first).send(body(6)).expect(200, { success: true });
    expect((await wallet()).balance).toBe(60);
  });

  it('S593: hai Own cùng thêm từ một màn hình, chỉ một người ghi được', async () => {
    const a = await operator(http, 'SUPER');
    const b = await operator(http, 'SUPER', 'second@example.com');
    const add = (who: typeof a, currentId: string | null, webhookKey: string) => http.post(path).set(who.h)
      .send({ ...bank, currentId, webhookKey, password: who.password, otp: who.codes.shift(), reason: 'Đổi nơi nhận tiền' });
    const results = await Promise.all([add(a, 'env', first), add(b, 'env', second)]);
    expect(results.map(r => r.status).sort()).toEqual([201, 404]);
    expect(results.find(r => r.status === 404)!.body.message).toBe('Tài khoản đã thay đổi. Vui lòng tải lại trang.');
    const current = async () => (await http.get(path).set(a.h).expect(200)).body.items[0].id;
    const id = await current();
    await add(a, null, first).expect(404);
    await add(a, id, first).expect(201);
    await add(b, id, second).expect(404);
    await http.post(path + '/' + await current() + '/disable').set(a.h)
      .send({ password: a.password, otp: a.codes.shift(), reason: 'Ngừng nhận tiền' }).expect(200);
    await add(b, null, second).expect(201);
  });

  it('S593: API cũ vẫn gọi được platform_change_bank 6 tham số', async () => {
    const a = await operator(http, 'SUPER');
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [a.userId]);
      await c.query("SELECT platform_change_bank('add',null,$1,$2,'Đổi nơi nhận tiền',$3)", [bank, hashWebhookKey(first), bank]);
      expect((await c.query('SELECT * FROM platform_banks()')).rows).toHaveLength(2);
    } finally { await c.end(); }
  });

  it('đổi số, giữ/đổi khóa, kiểm QR, thư và nhật ký, ngừng không quay về env kể cả khi migrate', async () => {
    const a = await operator(http, 'SUPER');
    const b = await operator(http, 'SUPER', 'second@example.com');
    await operator(http, 'ADMIN', 'admin@example.com');
    const shop = await registerShop(http);
    mailer.sent.length = 0;
    const confirm = () => ({ password: a.password, reason: 'Đổi nơi nhận tiền', otp: a.codes.shift() });
    const wallet = async () => (await http.get('/v1/manage/wallet?amount=20000').set(shop.h).expect(200)).body;
    const responses: unknown[] = [];
    const list = async () => {
      const { body } = await http.get(path).set(a.h).expect(200);
      responses.push(body);
      return body.items;
    };
    const { topupCode, topup } = await wallet();
    expect(topup.accountNumber).toBe(TEST_PLATFORM_BANK.accountNumber);
    expect((await list())[0].id).toBe('env');
    const send = (key: string, id: number, accountNumber = bank.accountNumber) =>
      http.post('/v1/public/webhooks/sepay-platform').set('authorization', 'Apikey ' + key)
        .send({ id, transactionDate: '2026-12-06 10:00:00', accountNumber, transferType: 'in', transferAmount: 20000, content: topupCode });

    responses.push((await http.post(path).set(a.h).send({ ...bank, currentId: 'env', webhookKey: first, ...confirm() }).expect(201)).body);
    const qr = new URL((await wallet()).topup.qrUrl);
    expect(qr.searchParams.get('acc')).toBe(bank.vaNumber);
    await send(TEST_PLATFORM_BANK.webhookKey, 11, TEST_PLATFORM_BANK.accountNumber).expect(200);
    expect((await wallet()).balance).toBe(0);
    await send(first, 1).expect(200);
    const changed = { ...bank, accountNumber: '87654321', vaNumber: '' };
    responses.push((await http.put(path + '/' + (await list())[0].id).set(a.h).send({ ...changed, webhookKey: '', ...confirm() }).expect(200)).body);
    expect((await wallet()).topup.accountNumber).toBe(changed.accountNumber);
    await send(first, 2, changed.accountNumber).expect(200);
    responses.push((await http.put(path + '/' + (await list())[0].id).set(a.h).send({ ...changed, webhookKey: second, ...confirm() }).expect(200)).body);
    await syncPlatformSecrets(TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK.webhookKey);
    await send(first, 33, changed.accountNumber).expect(200);
    await send(first, 33, changed.accountNumber).expect(200);
    expect((await wallet()).balance).toBe(40);
    await send(second, 3, changed.accountNumber).expect(200);
    expect((await wallet()).balance).toBe(60);
    const items = await list();
    expect(items.filter((i: { disabledAt: string | null }) => !i.disabledAt)).toHaveLength(1);
    responses.push((await http.post(path + '/' + items[0].id + '/disable').set(a.h).send(confirm()).expect(200)).body);
    await syncPlatformSecrets(TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK.webhookKey);
    expect((await wallet()).topup).toBeNull();
    await send(second, 4, changed.accountNumber).expect(200);
    await send(TEST_PLATFORM_BANK.webhookKey, 4, TEST_PLATFORM_BANK.accountNumber).expect(200);
    await send('wrong', 5).expect(401);
    expect((await wallet()).balance).toBe(60);
    expect((await adminSql('SELECT review, merchant_id FROM platform_bank_transactions WHERE review IS NOT NULL')).rows)
      .toEqual(Array(4).fill({ review: 'OTHER_ACCOUNT', merchant_id: null }));
    expect((await adminSql("SELECT FROM platform_retired_keys WHERE expires_at BETWEEN now() + interval '29 days 23 hours' AND now() + interval '30 days'")).rowCount).toBe(3);
    await adminSql("UPDATE platform_retired_keys SET expires_at=now() - interval '1 second'");
    await send(second, 5, changed.accountNumber).expect(401);
    await send(TEST_PLATFORM_BANK.webhookKey, 6).expect(401);
    expect((await list()).every((i: { disabledAt: string | null }) => i.disabledAt)).toBe(true);
    const audit = (await adminSql("SELECT * FROM platform_audit_log WHERE actor_id=$1 AND target_type='bank' ORDER BY created_at", [a.userId])).rows;
    expect(audit.map((r) => r.action)).toEqual(['bank.add', 'bank.edit', 'bank.edit', 'bank.disable']);
    expect(mailer.sent.map((r) => r.message.to[0]).sort()).toEqual(Array(4).fill([a.email, b.email]).flat().sort());
    const exposed = JSON.stringify([responses, audit, mailer.sent]);
    for (const key of [first, second, TEST_PLATFORM_BANK.webhookKey]) {
      expect(exposed).not.toContain(key);
      expect(exposed).not.toContain(hashWebhookKey(key));
    }
  });
});
