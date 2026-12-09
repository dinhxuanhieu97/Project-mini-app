import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { v7 as uuidv7 } from 'uuid';
import { Shop, addMember, appRoleClient, createTestApp, registerShop, resetDb } from './helpers';

/**
 * Test chéo tenant (bắt buộc trong CI): merchant B không đọc/sửa/phát hành được dữ liệu của A,
 * kể cả khi biết appId; RLS chặn ở tầng DB chứ không chỉ ở tầng mã.
 */
describe('Cách ly dữ liệu giữa merchant', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let A: Shop;
  let B: Shop;
  const as = (merchantId: string) => (merchantId === A.merchantId ? A.h : B.h);

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());

  beforeEach(async () => {
    await resetDb();
    A = await registerShop(http, 'Shop A');
    B = await registerShop(http, 'Shop B');
    await http.post(`/v1/manage/apps/${A.appId}/releases`).set(as(A.merchantId)).expect(201);
    await http.post(`/v1/manage/apps/${B.appId}/releases`).set(as(B.merchantId)).expect(201);
  });

  it('API: B dùng appId của A → 404 cho đọc, lưu, phát hành, lịch sử, rollback; dữ liệu A không đổi', async () => {
    const draftA = (await http.get(`/v1/manage/apps/${A.appId}/draft`).set(as(A.merchantId))).body;

    await http.get(`/v1/manage/apps/${A.appId}/draft`).set(as(B.merchantId)).expect(404);
    const evil = structuredClone(draftA.config);
    evil.theme.primaryColor = '#ff0000';
    await http.put(`/v1/manage/apps/${A.appId}/draft`).set(as(B.merchantId)).send({ revision: 1, config: evil }).expect(404);
    await http.post(`/v1/manage/apps/${A.appId}/releases`).set(as(B.merchantId)).expect(404);
    await http.get(`/v1/manage/apps/${A.appId}/releases`).set(as(B.merchantId)).expect(404);
    await http.post(`/v1/manage/apps/${A.appId}/releases/1/rollback`).set(as(B.merchantId)).expect(404);

    const after = (await http.get(`/v1/manage/apps/${A.appId}/draft`).set(as(A.merchantId))).body;
    expect(after.revision).toBe(1);
    expect(after.config.theme.primaryColor).toBe(draftA.config.theme.primaryColor);
    const rels = (await http.get(`/v1/manage/apps/${A.appId}/releases`).set(as(A.merchantId))).body;
    expect(rels).toHaveLength(1);
  });

  it('Chủ shop B đặt x-merchant-id = shop A (không phải thành viên) → 403 cho mọi thao tác', async () => {
    const hdr = { ...B.h, 'x-merchant-id': A.merchantId };
    const r = await http.get(`/v1/manage/apps/${A.appId}/draft`).set(hdr).expect(403);
    expect(r.body.code).toBe('NOT_A_MEMBER');
    await http.post(`/v1/manage/apps/${A.appId}/releases`).set(hdr).expect(403);
  });

  it('Người thuộc cả hai shop: đang ở ngữ cảnh shop B vẫn không đụng được app của A (RLS theo shop đang chọn)', async () => {
    await addMember(A.merchantId, B.userId, 'OWNER');
    await http.get(`/v1/manage/apps/${A.appId}/draft`).set(B.h).expect(404);
    await http.post(`/v1/manage/apps/${A.appId}/releases`).set(B.h).expect(404);
    // Chọn đúng shop A thì được.
    await http.get(`/v1/manage/apps/${A.appId}/draft`).set({ ...B.h, 'x-merchant-id': A.merchantId }).expect(200);
    const me = await http.get('/v1/auth/me').set({ authorization: B.h.authorization! }).expect(200);
    expect(me.body.merchants.map((m: any) => m.name).sort()).toEqual(['Shop A', 'Shop B']);
  });

  it('Public: mỗi merchantId chỉ nhận đúng cấu hình của mình', async () => {
    const a = await http.get('/v1/public/miniapp-launch').query({ merchantId: A.merchantId }).expect(200);
    const b = await http.get('/v1/public/miniapp-launch').query({ merchantId: B.merchantId }).expect(200);
    expect(a.body.merchant.name).toBe('Shop A');
    expect(b.body.merchant.name).toBe('Shop B');
    expect(a.body.app.id).toBe(A.appId);
    await http.get('/v1/public/miniapp-launch').query({ merchantId: uuidv7() }).expect(404);
  });

  describe('Tầng DB (role ứng dụng, chịu RLS)', () => {
    it('role ứng dụng không phải superuser và không có BYPASSRLS', async () => {
      const c = await appRoleClient();
      try {
        const r = await c.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
        expect(r.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
      } finally {
        await c.end();
      }
    });

    it('không đặt app.merchant_id → không thấy hàng nào (đóng mặc định)', async () => {
      const c = await appRoleClient();
      try {
        for (const t of ['merchants', 'apps', 'app_drafts', 'app_releases', 'merchant_members']) {
          const r = await c.query(`SELECT count(*)::int AS n FROM ${t}`);
          expect([t, r.rows[0].n]).toEqual([t, 0]);
        }
      } finally {
        await c.end();
      }
    });

    it('đặt app.merchant_id = B → chỉ thấy dữ liệu B; ghi dữ liệu mang merchant_id của A bị RLS chặn', async () => {
      const c = await appRoleClient();
      try {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [B.merchantId]);
        const apps = await c.query('SELECT id FROM apps');
        expect(apps.rows.map((r) => r.id)).toEqual([B.appId]);
        const upd = await c.query(`UPDATE app_drafts SET revision = revision + 1 WHERE app_id = $1`, [A.appId]);
        expect(upd.rowCount).toBe(0);
        await expect(
          c.query(`INSERT INTO apps (id, merchant_id, kind, name) VALUES ($1, $2, 'website', 'x')`, [uuidv7(), A.merchantId]),
        ).rejects.toThrow(/row-level security/);
        await c.query('ROLLBACK');
      } finally {
        await c.end();
      }
    });

    it('bản phát hành bất biến: role ứng dụng không sửa/xóa được', async () => {
      const c = await appRoleClient();
      try {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [A.merchantId]);
        await expect(c.query(`UPDATE app_releases SET version = 99`)).rejects.toThrow(/permission denied/);
        await c.query('ROLLBACK');
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [A.merchantId]);
        await expect(c.query(`DELETE FROM app_releases`)).rejects.toThrow(/permission denied/);
        await c.query('ROLLBACK');
      } finally {
        await c.end();
      }
    });

    it('app.merchant_id đặt bằng set_config(..., true) không rò sang transaction sau trên cùng kết nối', async () => {
      const c = await appRoleClient();
      try {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [A.merchantId]);
        await c.query('COMMIT');
        const r = await c.query('SELECT count(*)::int AS n FROM apps');
        expect(r.rows[0].n).toBe(0);
      } finally {
        await c.end();
      }
    });
  });
});
