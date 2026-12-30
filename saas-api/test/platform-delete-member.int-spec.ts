import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { Client } from 'pg';
import { setPlatformAdmin } from '../scripts/platform-admin';
import { addMember, adminSql, appRoleClient, createTestApp, platformTransfer, publishDraft, registerShop, resetDb, TEST_DB_ADMIN_URL, TestClock, topUp, waitForLocked, type Shop } from './helpers';
import { enableOtp, operator } from './platform-fixture';

const reason = 'Xóa tài khoản thử nghiệm';
const path = (s: Shop) => '/v1/platform/users/' + s.userId + '/';
type Actor = Awaited<ReturnType<typeof operator>>;
const confirm = (a: Actor) => ({ reason, password: a.password, otp: a.codes.shift() });

describe('M1 — xóa member và bảo vệ người trong đội', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let a: Actor;
  const clock = new TestClock();
  beforeAll(async () => {
    app = await createTestApp({ clock });
    await app.listen(0, '127.0.0.1');
    http = request(app.getHttpServer());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => {
    clock.advance(3600_000);
    await resetDb();
    a = await operator(http, 'ADMIN', 'admin@example.com', clock.now());
  });

  const remove = (s: Shop, actor = a) =>
    http.post(path(s) + 'delete').set(actor.h).send({ email: s.email, ...confirm(actor) });
  async function denied(s: Shop) {
    const r = await remove(s).expect(409);
    expect(r.body.code).toBe('MEMBER_HAS_DATA');
    expect(r.body.message).toContain('Khóa');
    expect((await adminSql('SELECT 1 FROM users WHERE id=$1', [s.userId])).rowCount).toBe(1);
    expect((await adminSql('SELECT 1 FROM merchants WHERE id=$1', [s.merchantId])).rowCount).toBe(1);
    expect((await adminSql("SELECT 1 FROM platform_audit_log WHERE action='user.delete' AND target_id=$1", [s.userId])).rowCount).toBe(0);
  }
  async function direct(sql: string, s: Shop) {
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false), set_config('app.platform','on',false)", [a.userId]);
      return await c.query('SELECT ' + sql, [s.userId, s.email]);
    } finally { await c.end(); }
  }

  it('Admin tắt 2 lớp của member và thu phiên', async () => {
    const s = await registerShop(http);
    await enableOtp(http, s, clock.now());
    await http.post(path(s) + 'reset-2fa').set(a.h).send(confirm(a)).expect(200);
    await http.get('/v1/auth/me').set(s.h).expect(401);
    expect((await adminSql('SELECT totp_enabled_at FROM users WHERE id=$1', [s.userId])).rows[0].totp_enabled_at).toBeNull();
  });

  it.each(['ADMIN', 'SUPER'])('Admin không tắt 2 lớp hoặc xóa %s qua API và DB', async role => {
    const b = await operator(http, role, 'b@example.com', clock.now());
    const r = await http.post(path(b) + 'reset-2fa').set(a.h).send(confirm(a)).expect(409);
    expect(r.body.code).toBe('STAFF_PROTECTED');
    await expect(direct('platform_reset_2fa($1,$2)', b)).rejects.toMatchObject({ code: 'PA001' });
    await denied(b);
    await expect(direct("platform_delete_member($1,$2,'test')", b)).rejects.toMatchObject({ code: 'PA007' });
    await http.get('/v1/platform/me').set(b.h).expect(200);
  });

  it('không tự xóa', async () => { await denied(a); });

  it('đòi đủ xác nhận mức 3 và kiểm lại email trong DB', async () => {
    const s = await registerShop(http);
    const post = (data: object) => http.post(path(s) + 'delete').set(a.h).send(data);
    const input = { email: s.email, ...confirm(a) };
    for (const key of ['otp', 'reason', 'password', 'email']) await post({ ...input, [key]: undefined }).expect(400);
    await post({ ...input, email: a.email }).expect(400);
    await expect(direct("platform_delete_member($1,$2,'test')", { ...s, email: a.email })).rejects.toMatchObject({ code: 'PA006' });
    await http.get('/v1/auth/me').set(s.h).expect(200);
  });

  it('xóa cả cửa hàng trống, thu mọi phiên, lưu đúng nhật ký và đăng ký lại được', async () => {
    const s = await registerShop(http, 'Mới', 'new@example.com', undefined, { verified: false });
    const login = await http.post('/v1/auth/login').send({ email: s.email, password: s.password }).expect(200);
    const other = await registerShop(http);
    await topUp(http, other, 20000);
    const snapshot = async () => (await adminSql(`SELECT to_jsonb(m) shop, to_jsonb(mm) member, to_jsonb(w) wallet,
      to_jsonb(l) ledger, to_jsonb(i) invoice, to_jsonb(ap) app, to_jsonb(d) draft, to_jsonb(u) owner
      FROM merchants m JOIN merchant_members mm ON mm.merchant_id=m.id JOIN users u ON u.id=mm.user_id
      JOIN wallets w ON w.merchant_id=m.id JOIN credit_ledger l ON l.merchant_id=m.id JOIN invoices i ON i.merchant_id=m.id
      JOIN apps ap ON ap.merchant_id=m.id JOIN app_drafts d ON d.app_id=ap.id WHERE m.id=$1`, [other.merchantId])).rows;
    const before = await snapshot();
    expect(before).toHaveLength(1);
    await remove(s).expect(200);
    expect(await snapshot()).toEqual(before);
    expect((await adminSql('SELECT 1 FROM merchants WHERE id=$1', [s.merchantId])).rowCount).toBe(0);
    for (const token of [s.accessToken, login.body.accessToken])
      await http.get('/v1/auth/me').set('authorization', 'Bearer ' + token).expect(401);
    await http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    const log = await adminSql("SELECT * FROM platform_audit_log WHERE target_id=$1 AND action='user.delete'", [s.userId]);
    expect(log.rows).toEqual([expect.objectContaining({ actor_id: a.userId, actor_role: 'ADMIN', target_label: s.email,
      before: { email: s.email, name: 'Chủ shop' }, after: null, reason })]);
    expect((await registerShop(http, 'Mới', s.email)).userId).not.toBe(s.userId);
  });

  it('xóa được khi mới soạn nháp từ mẫu, điền thiết lập và có ghi chú của đội', async () => {
    const email = 'mau@example.com', password = 'mat-khau-dai-1';
    const r = await http.post('/v1/auth/register').send({ email, password, name: 'Lan', shopName: 'Theo mẫu', templateSlug: 'gio-nha' }).expect(201);
    const s = { userId: r.body.user.id, merchantId: r.body.merchants[0].id, email } as Shop;
    expect((await adminSql('SELECT 1 FROM content_items WHERE merchant_id=$1', [s.merchantId])).rowCount).toBeGreaterThan(3);
    await adminSql('INSERT INTO setup_preferences(merchant_id,hidden) VALUES($1,true)', [s.merchantId]);
    await http.post(path(s) + 'notes').set(a.h).send({ body: 'Khách gõ sai email', clientRef: randomUUID() }).expect(200);
    await remove(s).expect(200);
    expect((await adminSql('SELECT 1 FROM content_items WHERE merchant_id=$1', [s.merchantId])).rowCount).toBe(0);
    expect((await adminSql("SELECT 1 FROM platform_audit_log WHERE target_id=$1 AND action='user.note'", [s.userId])).rowCount).toBe(1);
  });

  it.each(['OWNER', 'ADMIN', 'STAFF'] as const)('từ chối khi đang là %s của cửa hàng khác', async role => {
    const s = await registerShop(http);
    await addMember(a.merchantId, s.userId, role);
    await denied(s);
    expect((await adminSql('SELECT role FROM merchant_members WHERE merchant_id=$1 AND user_id=$2', [a.merchantId, s.userId])).rows).toEqual([{ role }]);
  });

  it.each(['OWNER', 'ADMIN', 'STAFF'])('từ chối lời mời %s chỉ liên kết qua email', async role => {
    const s = await registerShop(http);
    await adminSql(`INSERT INTO merchant_invites(id,merchant_id,email,role,token_hash,expires_at)
      VALUES(gen_random_uuid(),$1,$2,$3,'hash',now()+interval '1 day')`, [a.merchantId, s.email, role]);
    await denied(s);
  });

  it('chủ không được xóa khi cửa hàng còn người khác', async () => {
    const s = await registerShop(http);
    await addMember(s.merchantId, a.userId, 'STAFF');
    await denied(s);
  });

  it('đã xuất bản rồi về nháp vẫn bị chặn cả ở DB', async () => {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    await adminSql('UPDATE apps SET published_release_id=NULL WHERE id=$1', [s.appId]);
    await expect(direct("platform_delete_member($1,$2,'test')", s)).rejects.toMatchObject({ code: 'PA007' });
    await denied(s);
  });

  it.each(['users', 'merchants'])('chặn gói trả phí trên %s', async table => {
    const s = await registerShop(http);
    await adminSql("INSERT INTO plans(key,name,limits) VALUES('paid_m1','Pro','{}') ON CONFLICT DO NOTHING");
    try {
      await adminSql(`UPDATE ${table} SET plan_key='paid_m1' WHERE id=$1`, [table === 'users' ? s.userId : s.merchantId]);
      await denied(s);
    } finally {
      await adminSql(`UPDATE ${table} SET plan_key='free' WHERE id=$1`, [table === 'users' ? s.userId : s.merchantId]);
      await adminSql("DELETE FROM plans WHERE key='paid_m1'");
    }
  });

  const bank = `INSERT INTO platform_bank_transactions(merchant_id,provider_txn_id,account_number,amount,content,transaction_at)
    VALUES($1,'m1','123',1000,'nap',now())`;
  it.each([
    ['đơn', `INSERT INTO orders(id,merchant_id,code,client_ref,customer_name,customer_phone,customer_address,total,subtotal)
      VALUES(gen_random_uuid(),$1,'T1',gen_random_uuid(),'A','0901234567','Hà Nội',1,1)`],
    ['lịch', `INSERT INTO bookings(id,merchant_id,code,client_ref,service_id,service_name,price,duration_min,starts_at,ends_at,customer_name,customer_phone)
      VALUES(gen_random_uuid(),$1,'T1',gen_random_uuid(),gen_random_uuid(),'Spa',0,30,now(),now()+interval '30 min','A','0901234567')`],
    ['khách', "INSERT INTO customers(id,merchant_id,name,phone) VALUES(gen_random_uuid(),$1,'A','0901234567')"],
    ['phản ánh', `INSERT INTO feedback_tickets(id,merchant_id,code,client_ref,topic,content,customer_name,customer_phone)
      VALUES(gen_random_uuid(),$1,'PA-234567',gen_random_uuid(),'A','B','C','0901234567')`],
    ['hồ sơ', `INSERT INTO dossiers(id,merchant_id,receipt_code,procedure_name,received_on,phone_last4)
      VALUES(gen_random_uuid(),$1,'ABC','A',current_date,'1234')`],
    ['khoản nạp', bank],
    ['hóa đơn', `WITH tx AS (${bank.replace('VALUES($1', 'VALUES(NULL')} RETURNING id)
      INSERT INTO invoices(merchant_id,bank_tx_id,credits,total_vnd,pretax_vnd,vat_vnd,paid_at) SELECT $1,id,1,1000,1000,0,now() FROM tx`],
    ['kết nối ngân hàng', `INSERT INTO payment_accounts(merchant_id,bank_code,account_number,account_name,webhook_key_hash)
      VALUES($1,'MB','12345678','A','hash')`],
    ['cổng thanh toán', "INSERT INTO payment_gateways(id,merchant_id,provider,public_id,secrets_enc) VALUES(gen_random_uuid(),$1,'momo','abc','secret')"],
    ['Zalo', "INSERT INTO zalo_apps(merchant_id,mini_app_id,zalo_app_id) VALUES($1,'123456','123456')"],
    ['dữ liệu khác', "INSERT INTO entitlements(id,merchant_id,key,quota) VALUES(gen_random_uuid(),$1,'x',1)"],
  ])('chặn khi có %s', async (_, sql) => {
    const s = await registerShop(http);
    await adminSql(sql, [s.merchantId]);
    await denied(s);
  });

  it('chặn dòng sổ Credit kể cả số dư bằng 0', async () => {
    const s = await registerShop(http);
    await http.get('/v1/manage/wallet').set(s.h).expect(200);
    await adminSql(`INSERT INTO credit_ledger(merchant_id,delta,balance_after,kind,ref,note)
      VALUES($1,1,1,'adjust','x','A'),($1,-1,0,'adjust','y','B')`, [s.merchantId]);
    await denied(s);
  });

  it('S595: mã nạp chỉ có ở code vẫn chặn xóa đến khi xử lý xong', async () => {
    const s = await registerShop(http);
    const { topupCode } = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    await platformTransfer(http, { content: 'Chuyen tien', amount: 500 }).send({ code: topupCode.toLowerCase() }).expect(200);
    expect((await adminSql('SELECT topup_codes, review FROM platform_bank_transactions')).rows)
      .toEqual([{ topup_codes: [topupCode], review: 'TOO_SMALL' }]);
    await denied(s);
    await adminSql("UPDATE platform_bank_transactions SET resolution='IGNORED', resolved_by=$1, resolved_at=now(), resolution_note='x'", [a.userId]);
    await remove(s).expect(200);
  });

  it.each([
    ['sai tài khoản nhận', { amount: 300000, accountNumber: '111222333' }],
    ['dưới 1 Credit', { amount: 500 }],
  ])('S555: chặn khi còn khoản chuyển %s chờ xem lại mang mã nạp của họ', async (_, t) => {
    const s = await registerShop(http);
    const { topupCode } = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    // Ngân hàng đổi hoa thường và thêm dấu cách, như lúc ghi nhận nạp tiền.
    await platformTransfer(http, { content: `CT ${topupCode.slice(0, 5)} ${topupCode.slice(5).toLowerCase()} nap`, ...t }).expect(200);
    await adminSql("UPDATE platform_bank_transactions SET topup_codes='{}'"); // Dòng trước 069.
    await denied(s);
    await adminSql("UPDATE platform_bank_transactions SET resolution='IGNORED', resolved_by=$1, resolved_at=now(), resolution_note='x'", [a.userId]);
    await remove(s).expect(200);
  });

  it('từ chối khóa ngoại mới như tên miền dù có ON DELETE CASCADE', async () => {
    const s = await registerShop(http);
    const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await c.connect();
    try {
      await c.query('BEGIN');
      await c.query('CREATE TABLE m1_domains(shop_id uuid REFERENCES merchants(id) ON DELETE CASCADE)');
      await c.query('INSERT INTO m1_domains VALUES($1)', [s.merchantId]);
      await c.query('SET LOCAL ROLE saas_app');
      await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.platform','on',true)", [a.userId]);
      await expect(c.query('SELECT platform_delete_member($1,$2,$3)', [s.userId, s.email, reason]))
        .rejects.toMatchObject({ code: 'PA007' });
    } finally {
      await c.query('ROLLBACK');
      await c.end();
    }
  });

  it('Chủ nền tảng chưa bật 2 lớp xác nhận bằng mật khẩu, xóa được cả hai cửa hàng trống', async () => {
    const b = await registerShop(http);
    await setPlatformAdmin(TEST_DB_ADMIN_URL, b.email, true, 'SUPER');
    const login = await http.post('/v1/platform/auth/login').send({ email: b.email, password: b.password }).expect(200);
    const s = await registerShop(http);
    const { rows } = await adminSql("INSERT INTO merchants(id,name) VALUES(gen_random_uuid(),'Shop 2') RETURNING id");
    await addMember(rows[0].id, s.userId, 'OWNER');
    const post = (password: string) => http.post(path(s) + 'delete').set('authorization', 'Bearer ' + login.body.accessToken)
      .send({ password, reason, email: s.email });
    expect((await post('sai-mat-khau').expect(400)).body.code).toBe('WRONG_PASSWORD');
    await post(b.password).expect(200);
    expect((await adminSql('SELECT 1 FROM merchants WHERE id IN ($1,$2)', [s.merchantId, rows[0].id])).rowCount).toBe(0);
  });

  it('hai người cùng xóa chỉ thành công và ghi nhật ký một lần', async () => {
    const s = await registerShop(http);
    const b = await operator(http, 'SUPER', 'super@example.com', clock.now());
    const results = await Promise.all([remove(s), remove(s, b)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 404]);
    expect((await adminSql("SELECT 1 FROM platform_audit_log WHERE target_id=$1 AND action='user.delete'", [s.userId])).rowCount).toBe(1);
  });

  it('xóa giữ khóa trước thì webhook vẫn lưu tiền vào danh sách chưa khớp', async () => {
    const s = await registerShop(http);
    const wallet = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    const c = await appRoleClient();
    let transfer;
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.user_id',$1,true),set_config('app.platform','on',true)", [a.userId]);
      await c.query('SELECT platform_delete_member($1,$2,$3)', [s.userId, s.email, reason]);
      transfer = platformTransfer(http, { content: 'CT ' + wallet.topupCode, amount: 20000 }).then(r => r);
      await waitForLocked(1);
      await c.query('COMMIT');
    } finally { await c.end(); }
    expect((await transfer)?.status).toBe(200);
    expect((await adminSql('SELECT merchant_id,review,amount::int FROM platform_bank_transactions')).rows)
      .toEqual([{ merchant_id: null, review: 'UNMATCHED', amount: 20000 }]);
  }, 25000);

  it('xóa chờ nạp tiền đang chạy và giữ đủ số dư, sổ, hóa đơn', async () => {
    const s = await registerShop(http);
    const wallet = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await c.connect();
    let transfer, deletion;
    try {
      await c.query('BEGIN');
      await c.query('SELECT 1 FROM wallets WHERE merchant_id=$1 FOR UPDATE', [s.merchantId]);
      transfer = platformTransfer(http, { content: 'CT ' + wallet.topupCode, amount: 20000 }).then(r => r);
      await waitForLocked(1);
      deletion = remove(s).then(r => r);
      await waitForLocked(2);
    } finally {
      await c.query('ROLLBACK');
      await c.end();
    }
    expect((await transfer)?.status).toBe(200);
    expect((await deletion)?.body.code).toBe('MEMBER_HAS_DATA');
    const saved = await adminSql(`SELECT balance::int,delta::int,credits::int FROM wallets JOIN credit_ledger USING(merchant_id)
      JOIN invoices USING(merchant_id) WHERE merchant_id=$1`, [s.merchantId]);
    expect(saved.rows).toEqual([{ balance: 20, delta: 20, credits: 20 }]);
  }, 25000);

  it('xóa chờ xuất bản đang chạy và giữ bản phát hành', async () => {
    const s = await registerShop(http);
    const c = await appRoleClient();
    await c.query("SELECT pg_advisory_lock(hashtext('publish:' || $1))", [s.userId]);
    const publish = publishDraft(http, s.appId, s.h);
    let deletion;
    try {
      await waitForLocked(1);
      deletion = remove(s).then(r => r);
      await waitForLocked(2);
    } finally { await c.end(); }
    await publish;
    expect((await deletion)?.body.code).toBe('MEMBER_HAS_DATA');
    expect((await adminSql('SELECT 1 FROM app_releases WHERE merchant_id=$1', [s.merchantId])).rowCount).toBe(1);
  }, 25000);
});
