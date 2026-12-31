import { enableFeature } from './feature-fixture';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { MediaService } from '../src/content/media.service';
import { DbService } from '../src/db/db.service';
import { ShopPurgeService } from '../src/templates/shop-purge.service';
import { MEDIA_OPTIONS } from '../src/tokens';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, setMerchantStatus, type Shop, limitShops, setPlan, unlimitedShops, publishDraft } from './helpers';

/** S170: xóa cửa hàng (ngừng và ẩn), khôi phục trong 30 ngày. */
describe('Xóa và khôi phục cửa hàng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();
  const DAY = 86_400_000;

  beforeAll(async () => {
    app = await createTestApp({ clock, mailer, platformSmtp: true });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    clock.advance(2 * 3600_000);
  });

  /** Đăng nhập lại: đồng hồ test nhảy nhiều ngày thì token cũ đã hết hạn. */
  const login = async (s: Shop) => {
    const r = await http.post('/v1/auth/login').send({ email: s.email, password: s.password }).expect(200);
    return { authorization: `Bearer ${r.body.accessToken}` };
  };
  const bearer = (s: Shop) => ({ authorization: s.h.authorization });
  const remove = (by: Shop, shop: Shop, name = 'Luna Spa', password = by.password) =>
    http.delete(`/v1/manage/shops/${shop.merchantId}`).set({ ...bearer(by), 'x-merchant-id': shop.merchantId }).send({ name, password });
  const myShops = async (s: Shop) => (await http.get('/v1/auth/me').set(bearer(s)).expect(200)).body.merchants.map((m: { id: string }) => m.id);
  const publish = (s: Shop) => publishDraft(http, s.appId, s.h);
  const launch = (s: Shop) => http.get(`/v1/public/miniapp-launch?merchantId=${s.merchantId}`);

  it('xóa thì ẩn khỏi danh sách, khách không vào được, khôi phục thì như cũ', async () => {
    const s = await registerShop(http);
    await publish(s);
    await launch(s).expect(200);

    const r = await remove(s, s, '  luna spa ').expect(200);
    expect(r.body).toMatchObject({ id: s.merchantId, name: 'Luna Spa' });
    expect(Date.parse(r.body.restoreUntil) - Date.parse(r.body.deletedAt)).toBe(30 * DAY);
    expect(await myShops(s)).toEqual([]);
    await launch(s).expect(404);
    await http.get(`/v1/public/content?merchantId=${s.merchantId}`).expect(404);
    const blocked = await http.get('/v1/manage/profile').set(s.h).expect(403);
    expect(blocked.body.code).toBe('SHOP_DELETED');

    const list = await http.get('/v1/manage/shops/deleted').set(bearer(s)).expect(200);
    expect(list.body.map((x: { id: string }) => x.id)).toEqual([s.merchantId]);

    await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(s)).expect(200);
    expect(await myShops(s)).toEqual([s.merchantId]);
    await launch(s).expect(200);
    await http.get('/v1/manage/profile').set(s.h).expect(200);
    expect((await http.get('/v1/manage/shops/deleted').set(bearer(s)).expect(200)).body).toEqual([]);
  });

  it('sai tên hoặc sai mật khẩu thì không xóa', async () => {
    const s = await registerShop(http);
    expect((await remove(s, s, 'Tên khác').expect(400)).body.code).toBe('SHOP_NAME_MISMATCH');
    expect((await remove(s, s, 'Luna Spa', 'mat-khau-sai-ne').expect(400)).body.code).toBe('WRONG_PASSWORD');
    expect(await myShops(s)).toEqual([s.merchantId]);
  });

  it('id trên đường dẫn khác cửa hàng đang thao tác thì từ chối', async () => {
    const s = await registerShop(http);
    const other = await registerShop(http, 'Shop khác');
    await http.delete(`/v1/manage/shops/${other.merchantId}`).set(s.h).send({ name: 'Shop khác', password: s.password }).expect(400);
    expect(await myShops(other)).toEqual([other.merchantId]);
  });

  it('chỉ Chủ được xóa; người ngoài không xóa, không thấy, không khôi phục được', async () => {
    const s = await registerShop(http);
    const admin = await registerShop(http, 'Shop của quản lý');
    const other = await registerShop(http, 'Shop khác');
    await addMember(s.merchantId, admin.userId, 'ADMIN');
    expect((await remove(admin, s).expect(403)).body.code).toBe('FORBIDDEN');
    expect((await remove(other, s).expect(403)).body.code).toBe('NOT_A_MEMBER');

    await remove(s, s).expect(200);
    expect(await myShops(admin)).toEqual([admin.merchantId]);
    expect((await http.get('/v1/manage/shops/deleted').set(bearer(admin)).expect(200)).body).toEqual([]);
    expect((await http.get('/v1/manage/shops/deleted').set(bearer(other)).expect(200)).body).toEqual([]);
    await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(admin)).expect(404);
    await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(other)).expect(404);
  });

  it('quá 30 ngày thì không khôi phục được và không còn trong danh sách', async () => {
    const s = await registerShop(http);
    await remove(s, s).expect(200);
    clock.advance(31 * DAY);
    const h = await login(s);
    expect((await http.get('/v1/manage/shops/deleted').set(h).expect(200)).body).toEqual([]);
    await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(h).expect(404);
  });

  it('cửa hàng đã xóa không tính vào giới hạn; đủ giới hạn thì chưa khôi phục được', async () => {
    const s = await registerShop(http);
    const create = () => http.post('/v1/manage/shops').set(bearer(s)).send({ shopName: 'Thêm', templateSlug: 'spa' });
    await limitShops(s.userId, 3);
    for (let i = 0; i < 2; i++) await create().expect(201);
    expect((await create().expect(422)).body.code).toBe('SHOP_LIMIT');
    await remove(s, s).expect(200);
    await create().expect(201);
    const r = await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(s)).expect(422);
    expect(r.body.code).toBe('SHOP_LIMIT');
  });

  it('gói Miễn phí cho 2 cửa hàng: tài khoản đang có nhiều hơn vẫn khôi phục được, trừ khi đã tạo cái khác thế vào', async () => {
    const s = await registerShop(http);
    const create = () => http.post('/v1/manage/shops').set(bearer(s)).send({ shopName: 'Thêm', templateSlug: 'spa' });
    const restore = () => http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(s));
    await create().expect(201);
    expect((await create().expect(422)).body.code).toBe('SHOP_LIMIT');

    // Tài khoản có 3 cửa hàng từ trước khi có mức này.
    await limitShops(s.userId, 3);
    await create().expect(201);
    await setPlan(s.userId, 'free');
    await remove(s, s).expect(200);
    await restore().expect(200);

    await remove(s, s).expect(200);
    await limitShops(s.userId, 3);
    await create().expect(201);
    await setPlan(s.userId, 'free');
    expect((await restore().expect(422)).body.code).toBe('SHOP_LIMIT');
  });

  it('lời mời vào cửa hàng đã xóa không còn dùng được', async () => {
    const s = await registerShop(http);
    await enableFeature(s, 'members');
    await http.post('/v1/manage/members/invites').set(s.h).send({ email: 'moi@example.com', role: 'STAFF' }).expect(201);
    const token = mailer.sent.at(-1)!.message.text.match(/invite\?token=([A-Za-z0-9_-]+)/)![1]!;
    await remove(s, s).expect(200);
    expect((await http.post('/v1/auth/invites/preview').send({ token }).expect(400)).body.code).toBe('INVALID_TOKEN');
  });

  it('cửa hàng bị nền tảng tạm ngưng thì chủ không xóa được để rồi khôi phục thành hoạt động', async () => {
    const s = await registerShop(http);
    await setMerchantStatus(s.merchantId, 'suspended');
    expect((await remove(s, s).expect(403)).body.code).toBe('MERCHANT_SUSPENDED');
    await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(s)).expect(404);
  });

  it('role ứng dụng vẫn không tự ghi được trạng thái cửa hàng', async () => {
    const s = await registerShop(http);
    const c = await appRoleClient();
    try {
      await c.query(`SELECT set_config('app.merchant_id', $1, false)`, [s.merchantId]);
      await expect(c.query(`UPDATE merchants SET status = 'deleted' WHERE id = $1`, [s.merchantId])).rejects.toThrow(/permission denied/);
      // Không có người dùng trong ngữ cảnh: hàm không đổi gì.
      expect((await c.query('SELECT delete_shop(now()) AS ok')).rows[0].ok).toBe(false);
    } finally {
      await c.end();
    }
  });

  describe('xóa hẳn (S176)', () => {
    /** Những bảng có merchant_id được giữ lại sau khi xóa hẳn: chứng từ và nhật ký. */
    const KEPT = ['platform_audit_log', 'wallets', 'credit_ledger', 'platform_bank_transactions', 'addon_orders', 'addon_order_requests', 'billing_profiles', 'invoices', 'security_events'];

    async function admin<T>(fn: (c: Client) => Promise<T>): Promise<T> {
      const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
      await c.connect();
      try {
        return await fn(c);
      } finally {
        await c.end();
      }
    }
    /** Số dòng của cửa hàng ở mọi bảng có cột merchant_id (bảng mới thêm sau này cũng bị soi). */
    const rows = (merchantId: string) =>
      admin(async (c) => {
        const tables = await c.query(
          `SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables x USING (table_schema, table_name)
           WHERE c.table_schema = 'public' AND c.column_name = 'merchant_id' AND x.table_type = 'BASE TABLE'`,
        );
        const found: Record<string, number> = {};
        for (const { t } of tables.rows) {
          const n = (await c.query(`SELECT count(*)::int AS n FROM ${t} WHERE merchant_id = $1`, [merchantId])).rows[0].n;
          if (n) found[t] = n;
        }
        return found;
      });
    const merchant = (id: string) => admin(async (c) => (await c.query('SELECT status, purged_at FROM merchants WHERE id = $1', [id])).rows[0]);
    const age = (id: string, days: number) => admin(async (c) => c.query(`UPDATE merchants SET deleted_at = now() - make_interval(days => $2) WHERE id = $1`, [id, days]));
    const mediaDir = (id: string) => join((app.get(MEDIA_OPTIONS) as { dir: string }).dir, id);
    const purgeJob = () => app.get(ShopPurgeService).run();
    const nonKept = async (id: string) => Object.keys(await rows(id)).filter((t) => !KEPT.includes(t));

    /** Cửa hàng từ mẫu, đã xuất bản, có một đơn, một lịch, tài khoản nhận tiền và một dòng ví. */
    async function fullShop(): Promise<Shop> {
      const s = await registerShop(http);
      await unlimitedShops(s.userId);
      const made = await http.post('/v1/manage/shops').set(bearer(s)).send({ shopName: 'Luna Spa', templateSlug: 'spa' }).expect(201);
      const shop: Shop = { ...s, merchantId: made.body.id, appId: made.body.appId, h: { authorization: s.h.authorization!, 'x-merchant-id': made.body.id as string } };
      await publish(shop);
      const product = (await http.post('/v1/manage/content/product').set(shop.h).send({ title: 'Serum', data: { price: 100000 } }).expect(201)).body;
      await http
        .post('/v1/public/orders')
        .query({ merchantId: shop.merchantId })
        .send({ clientRef: '7b0c1f2e-1111-4222-8333-444455556666', items: [{ productId: product.id, quantity: 1 }], customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi' }, paymentMethod: 'cod', expectedTotal: 100000 })
        .expect(201);
      await http.put('/v1/manage/payments/account').set(shop.h).send({ bankCode: 'MBBank', accountNumber: '0000011111', accountName: 'X', password: s.password }).expect(200);
      // Đổi tài khoản một lần để bảng lịch sử cũng có dữ liệu cần xóa.
      await http.put('/v1/manage/payments/account').set(shop.h).send({ bankCode: 'MBBank', accountNumber: '0000022222', accountName: 'X', password: s.password }).expect(200);
      // S345: hồ sơ tra cứu cũng phải bị xóa khi xóa hẳn cửa hàng.
      await http.post('/v1/manage/dossiers').set(shop.h).send({ code: 'HS-001', procedureName: 'Đăng ký khai sinh', receivedOn: '2026-12-21', phoneLast4: '5678' }).expect(201);
      // S193: cài đặt giao hàng cũng phải bị xóa khi xóa hẳn cửa hàng.
      await http.put('/v1/manage/shipping').set(shop.h).send({ delivery: true, pickup: true, fee: 15000 }).expect(200);
      // S194: tồn kho cũng phải bị xóa khi xóa hẳn cửa hàng.
      await http.put(`/v1/manage/products/${product.id}/stock`).set(shop.h).send({ track: true, levels: [{ variantId: null, quantity: 5, seen: null }] }).expect(200);
      // S195: mã giảm giá và lượt dùng cũng phải bị xóa khi xóa hẳn cửa hàng.
      await http.post('/v1/manage/vouchers').set(shop.h).send({ code: 'LAN20', type: 'percent', value: 20, startsAt: '2026-01-01T00:00:00Z', endsAt: '2099-01-01T00:00:00Z' }).expect(201);
      await admin(async (c) => {
        await c.query(
          `INSERT INTO voucher_redemptions (order_id, merchant_id, voucher_id, customer_id, amount)
           SELECT o.id, o.merchant_id, v.id, o.customer_id, 1 FROM orders o JOIN vouchers v ON v.merchant_id = o.merchant_id WHERE o.merchant_id = $1`,
          [shop.merchantId],
        );
        // S397: cổng thanh toán và khoản đang chờ cũng phải bị xóa khi xóa hẳn cửa hàng.
        await c.query(`INSERT INTO payment_gateways (id, merchant_id, provider, public_id, secrets_enc) VALUES (gen_random_uuid(), $1, 'zalopay', '2554', 'x')`, [shop.merchantId]);
        const miniApp = String(Date.now()) + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
        await c.query(`INSERT INTO zalo_apps (mini_app_id, zalo_app_id, merchant_id, checkout_key_enc) VALUES ($1, $1, $2, 'x')`, [miniApp, shop.merchantId]);
        await c.query(`INSERT INTO zalo_checkouts (order_id, merchant_id, mini_app_id) SELECT id, merchant_id, $2 FROM orders WHERE merchant_id = $1 LIMIT 1`, [shop.merchantId, miniApp]);
        await c.query(
          `INSERT INTO payment_intents (id, merchant_id, order_id, gateway_id, provider_ref, amount, created_at, expires_at)
           SELECT gen_random_uuid(), o.merchant_id, o.id, g.id, 'x', 1, now(), now() FROM orders o JOIN payment_gateways g ON g.merchant_id = o.merchant_id WHERE o.merchant_id = $1`,
          [shop.merchantId],
        );
        // S45, S429: việc ghi nhận tay và tình trạng SePay cũng phải bị xóa.
        await c.query(`INSERT INTO sepay_status (merchant_id, last_ok_at) VALUES ($1, now())`, [shop.merchantId]);
        await c.query(
          `INSERT INTO bank_transactions (id, merchant_id, provider_txn_id, account_number, amount, content, transaction_at, review) VALUES (gen_random_uuid(), $1, 't1', 'x', 1, '', now(), 'UNMATCHED')`,
          [shop.merchantId],
        );
        await c.query(
          `INSERT INTO payment_actions (id, merchant_id, kind, bank_transaction_id, order_id, amount, created_by)
           SELECT gen_random_uuid(), o.merchant_id, 'ASSIGN', t.id, o.id, 1, $2 FROM orders o JOIN bank_transactions t ON t.merchant_id = o.merchant_id WHERE o.merchant_id = $1`,
          [shop.merchantId, s.userId],
        );
        await c.query(`INSERT INTO wallets (merchant_id, topup_code, balance) VALUES ($1, $2, 5000) ON CONFLICT (merchant_id) DO NOTHING`, [
          shop.merchantId,
          `NAP${randomBytes(5).toString('hex').toUpperCase()}`,
        ]);
        await c.query(`INSERT INTO credit_ledger (merchant_id, delta, balance_after, kind, ref, note) VALUES ($1, 5000, 5000, 'adjust', 'adjust:' || gen_random_uuid(), 'test')`, [shop.merchantId]);
      });
      return shop;
    }
    const removeNow = (s: Shop, permanent: boolean) =>
      http.delete(`/v1/manage/shops/${s.merchantId}`).set(s.h).send({ name: 'Luna Spa', password: s.password, permanent });
    const purge = (by: Shop, shop: Shop, name = 'Luna Spa', password = by.password) =>
      http.post(`/v1/manage/shops/${shop.merchantId}/purge`).set(bearer(by)).send({ name, password });

    it('xóa hẳn ngay: hết dữ liệu và file ảnh, còn chứng từ, không khôi phục được', async () => {
      const s = await fullShop();
      expect((await nonKept(s.merchantId)).length).toBeGreaterThan(5);
      expect(existsSync(mediaDir(s.merchantId))).toBe(true);

      const r = await removeNow(s, true).expect(200);
      expect(r.body).toEqual({ id: s.merchantId, name: 'Luna Spa', purged: true });
      expect(await nonKept(s.merchantId)).toEqual([]);
      expect(Object.keys(await rows(s.merchantId))).toEqual(expect.arrayContaining(['wallets', 'credit_ledger', 'security_events']));
      expect(existsSync(mediaDir(s.merchantId))).toBe(false);
      expect((await merchant(s.merchantId)).purged_at).not.toBeNull();
      expect((await http.get('/v1/manage/shops/deleted').set(bearer(s)).expect(200)).body).toEqual([]);
      await http.post(`/v1/manage/shops/${s.merchantId}/restore`).set(bearer(s)).expect(404);
    });

    it('xóa hẳn cửa hàng không đụng tài khoản: còn cửa hàng khác và vẫn tạo thêm được', async () => {
      const s = await fullShop(); // cùng tài khoản đã có sẵn một cửa hàng trước đó
      const me = async () => (await http.get('/v1/auth/me').set(bearer(s)).expect(200)).body.merchants.map((m: { id: string }) => m.id) as string[];
      const before = await me();
      expect(before).toHaveLength(2);

      await removeNow(s, true).expect(200);
      expect(await me()).toEqual(before.filter((id) => id !== s.merchantId));
      await http.post('/v1/manage/shops').set(bearer(s)).send({ shopName: 'Cửa hàng mới', templateSlug: 'spa' }).expect(201);
      expect(await me()).toHaveLength(2);
    });

    it('xóa thường thì giữ dữ liệu; quá 30 ngày tác vụ nền mới xóa hẳn, cửa hàng khác không bị đụng', async () => {
      const s = await fullShop();
      const recent = await registerShop(http, 'Mới xóa');
      const live = await registerShop(http, 'Đang bán');
      await removeNow(s, false).expect(200);
      await http.delete(`/v1/manage/shops/${recent.merchantId}`).set(recent.h).send({ name: 'Mới xóa', password: recent.password }).expect(200);
      const before = await rows(s.merchantId);
      await age(s.merchantId, 29);
      expect(await purgeJob()).toBe(0);
      expect(await rows(s.merchantId)).toEqual(before);

      await age(s.merchantId, 31);
      expect(await purgeJob()).toBe(1);
      expect(await nonKept(s.merchantId)).toEqual([]);
      expect(existsSync(mediaDir(s.merchantId))).toBe(false);
      expect((await rows(recent.merchantId)).merchant_members).toBe(1);
      expect((await rows(live.merchantId)).apps).toBe(1);
      expect(await purgeJob()).toBe(0);
    });

    describe('dọn thư mục ảnh lỗi (S219)', () => {
      const failOnce = () => jest.spyOn(app.get(MediaService), 'discard').mockRejectedValueOnce(new Error('EIO: lỗi ổ đĩa giả lập'));
      const filesRemovedAt = (id: string) => admin(async (c) => (await c.query('SELECT files_removed_at FROM merchants WHERE id = $1', [id])).rows[0].files_removed_at);
      beforeEach(() => void jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined));
      afterEach(() => jest.restoreAllMocks());

      it('tác vụ nền dọn lỗi thì lượt sau thử lại, kể cả sau khi khởi động lại; dọn xong thì thôi', async () => {
        const s = await fullShop();
        await removeNow(s, false).expect(200);
        await age(s.merchantId, 31);
        const discard = failOnce();
        expect(await purgeJob()).toBe(1);
        expect(existsSync(mediaDir(s.merchantId))).toBe(true);

        // Đối tượng mới không nhớ gì từ lượt trước, như sau khi khởi động lại máy chủ.
        expect(await new ShopPurgeService(app.get(DbService), app.get(MediaService)).run()).toBe(0);
        expect(existsSync(mediaDir(s.merchantId))).toBe(false);
        expect(await filesRemovedAt(s.merchantId)).not.toBeNull();

        discard.mockClear();
        await purgeJob();
        expect(discard).not.toHaveBeenCalled();
      });

      it('chủ tự xóa hẳn mà dọn lỗi: vẫn báo xong, tác vụ nền dọn nốt, không đụng cửa hàng khác', async () => {
        const s = await fullShop();
        const live = await fullShop();
        const hidden = await fullShop();
        await removeNow(hidden, false).expect(200);
        failOnce();
        await removeNow(s, true).expect(200);
        expect(existsSync(mediaDir(s.merchantId))).toBe(true);
        expect(await filesRemovedAt(s.merchantId)).toBeNull();

        expect(await purgeJob()).toBe(0);
        expect(existsSync(mediaDir(s.merchantId))).toBe(false);
        expect(existsSync(mediaDir(live.merchantId))).toBe(true);
        expect(existsSync(mediaDir(hidden.merchantId))).toBe(true);
      });

      it('role ứng dụng không đánh dấu được cửa hàng chưa xóa hẳn', async () => {
        const s = await registerShop(http);
        const c = await appRoleClient();
        try {
          await c.query('SELECT mark_shop_files_removed($1)', [s.merchantId]);
          await c.query(`SELECT set_config('app.merchant_id', $1, false)`, [s.merchantId]);
          await expect(c.query('UPDATE merchants SET files_removed_at = now()')).rejects.toThrow(/permission denied/);
        } finally {
          await c.end();
        }
        expect(await filesRemovedAt(s.merchantId)).toBeNull();
      });
    });

    it('xóa hẳn cửa hàng trong mục đã xóa: đúng chủ, đúng tên, đúng mật khẩu', async () => {
      const s = await fullShop();
      const other = await registerShop(http, 'Shop khác');
      // Còn đang hoạt động thì không đi lối này được.
      await purge(s, s).expect(404);
      await removeNow(s, false).expect(200);
      expect((await purge(s, s, 'Sai tên').expect(400)).body.code).toBe('SHOP_NAME_MISMATCH');
      expect((await purge(s, s, 'Luna Spa', 'mat-khau-sai-ne').expect(400)).body.code).toBe('WRONG_PASSWORD');
      await purge(other, s, 'Luna Spa', other.password).expect(404);
      expect((await rows(s.merchantId)).orders).toBe(1);

      await purge(s, s).expect(200);
      expect(await nonKept(s.merchantId)).toEqual([]);
      await purge(s, s).expect(404);
    });

    it('role ứng dụng không tự xóa hẳn được cửa hàng của người khác', async () => {
      const s = await registerShop(http);
      const c = await appRoleClient();
      try {
        await c.query(`SELECT set_config('app.merchant_id', $1, false)`, [s.merchantId]);
        await expect(c.query('SELECT purge_shop_data($1)', [s.merchantId])).rejects.toThrow(/permission denied/);
        expect((await c.query('SELECT purge_shop() AS ok')).rows[0].ok).toBe(false);
      } finally {
        await c.end();
      }
      expect((await merchant(s.merchantId)).status).toBe('active');
    });
  });
});
