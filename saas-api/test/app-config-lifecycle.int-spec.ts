import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { TEST_CORS_ORIGIN, createTestApp, registerShop, resetDb, publishDraft } from './helpers';

describe('Vòng đời App Config: nháp → phát hành → Mini App đọc', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  async function newShop(name = 'Luna Spa') {
    const s = await registerShop(http, name);
    shops.set(s.merchantId, s.h);
    return s;
  }
  const shops = new Map<string, Record<string, string>>();
  const as = (merchantId: string) => shops.get(merchantId)!;

  it('health', async () => {
    await http.get('/health/live').expect(200, { ok: true });
    await http.get('/health/ready').expect(200, { ok: true });
  });

  it('CORS: chỉ origin trong danh sách được gọi từ trình duyệt', async () => {
    const ok = await http.get('/health/live').set('origin', TEST_CORS_ORIGIN).expect(200);
    expect(ok.headers['access-control-allow-origin']).toBe(TEST_CORS_ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBeUndefined();

    const evil = await http.get('/health/live').set('origin', 'https://evil.example').expect(200);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();

    const pre = await http
      .options('/v1/manage/apps/x/draft')
      .set('origin', TEST_CORS_ORIGIN)
      .set('access-control-request-method', 'PUT')
      .set('access-control-request-headers', 'authorization,x-merchant-id,content-type');
    expect(pre.status).toBe(204);
    expect(pre.headers['access-control-allow-methods']).toContain('PUT');
  });

  it('shop mới có bản nháp mặc định, chưa phát hành thì Mini App nhận 404', async () => {
    const { merchantId, appId } = await newShop();
    const d = await http.get(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).expect(200);
    expect(d.body.revision).toBe(1);
    expect(d.body.config.pages.home.blocks[0].props.title).toBe('Luna Spa');

    const l = await http.get('/v1/public/miniapp-launch').query({ merchantId }).expect(404);
    expect(l.body.code).toBe('NOT_FOUND');
  });

  it('sửa nháp → phát hành → Mini App thấy bản mới; sửa nháp tiếp chưa phát hành thì Mini App vẫn thấy bản cũ', async () => {
    const { merchantId, appId } = await newShop();
    const d = (await http.get(`/v1/manage/apps/${appId}/draft`).set(as(merchantId))).body;

    const c1 = structuredClone(d.config);
    c1.theme.primaryColor = '#db1c88';
    const s1 = await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 1, config: c1 }).expect(200);
    expect(s1.body.revision).toBe(2);

    const rel = await publishDraft(http, appId, as(merchantId));
    expect(rel.body).toMatchObject({ version: 1, runtimeVersion: 1, published: true });

    const l1 = await http.get('/v1/public/miniapp-launch').query({ merchantId }).expect(200);
    expect(l1.body).toMatchObject({ merchant: { name: 'Luna Spa' }, app: { releaseVersion: 1 }, runtimeVersion: 1 });
    expect(l1.body.config.theme.primaryColor).toBe('#db1c88');

    const c2 = structuredClone(c1);
    c2.theme.primaryColor = '#00aa55';
    await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 2, config: c2 }).expect(200);
    const l2 = await http.get('/v1/public/miniapp-launch').query({ merchantId }).expect(200);
    expect(l2.body.config.theme.primaryColor).toBe('#db1c88');
  });

  it('khóa lạc quan: lưu bằng revision cũ → 409', async () => {
    const { merchantId, appId } = await newShop();
    const d = (await http.get(`/v1/manage/apps/${appId}/draft`).set(as(merchantId))).body;
    await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 1, config: d.config }).expect(200);
    const r = await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 1, config: d.config }).expect(409);
    expect(r.body.code).toBe('REVISION_CONFLICT');
  });

  it('cấu hình sai → 400 kèm đường dẫn lỗi; liên kết ra web ngoài bị từ chối', async () => {
    const { merchantId, appId } = await newShop();
    const d = (await http.get(`/v1/manage/apps/${appId}/draft`).set(as(merchantId))).body;
    const bad = structuredClone(d.config);
    bad.pages.home.blocks.push({
      id: 'qa',
      type: 'quick_actions',
      variant: 'icon-square',
      props: { items: [{ label: 'Web', link: { kind: 'url', href: 'https://x.example' } }] },
    });
    const r = await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 1, config: bad }).expect(400);
    expect(r.body.code).toBe('INVALID_INPUT');
    expect(r.body.issues[0].path.slice(0, 4)).toEqual(['pages', 'home', 'blocks', 3]);
  });

  it('không phát hành được tính năng mà runtime hiện tại chưa hỗ trợ (ADR-001 D2) → 422', async () => {
    const { merchantId, appId } = await newShop();
    const d = (await http.get(`/v1/manage/apps/${appId}/draft`).set(as(merchantId))).body;
    const c = structuredClone(d.config);
    c.features = { miniChat: false, miniGame: true };
    await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 1, config: c }).expect(200);
    const r = await http.post(`/v1/manage/apps/${appId}/releases`).set(as(merchantId)).send({ revision: 2 }).expect(422);
    expect(r.body.code).toBe('NOT_PUBLISHABLE');
    await http.get('/v1/public/miniapp-launch').query({ merchantId }).expect(404);
  });

  describe('chỉ phát hành đúng bản nháp người dùng đã xác nhận', () => {
    const draft = async (s: { appId: string; merchantId: string }) => (await http.get(`/v1/manage/apps/${s.appId}/draft`).set(as(s.merchantId)).expect(200)).body;
    const recolor = async (s: { appId: string; merchantId: string }, color: string) => {
      const d = await draft(s);
      d.config.theme.primaryColor = color;
      return (await http.put(`/v1/manage/apps/${s.appId}/draft`).set(as(s.merchantId)).send({ revision: d.revision, config: d.config }).expect(200)).body;
    };
    const release = (s: { appId: string; merchantId: string }, body?: object) => http.post(`/v1/manage/apps/${s.appId}/releases`).set(as(s.merchantId)).send(body);

    it('tab khác lưu nháp sau khi mở hộp xác nhận → 409, khách vẫn thấy bản cũ; xác nhận lại bản mới thì được', async () => {
      const s = await newShop();
      const seen = await recolor(s, '#111111');
      await release(s, { revision: seen.revision }).expect(201);

      const confirmed = await draft(s);
      const other = await recolor(s, '#222222');
      const r = await release(s, { revision: confirmed.revision }).expect(409);
      expect(r.body.code).toBe('REVISION_CONFLICT');
      const live = () => http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId }).expect(200);
      expect((await live()).body).toMatchObject({ app: { releaseVersion: 1 }, config: { theme: { primaryColor: '#111111' } } });
      expect((await http.get(`/v1/manage/apps/${s.appId}/releases`).set(as(s.merchantId))).body).toHaveLength(1);

      await release(s, { revision: other.revision }).expect(201);
      expect((await live()).body).toMatchObject({ app: { releaseVersion: 2 }, config: { theme: { primaryColor: '#222222' } } });
    });

    it('thiếu hoặc sai kiểu revision → 400, không phát hành', async () => {
      const s = await newShop();
      for (const body of [undefined, {}, { revision: '1' }, { revision: null }]) expect((await release(s, body).expect(400)).body.code).toBe('INVALID_INPUT');
      expect((await http.get(`/v1/manage/apps/${s.appId}/releases`).set(as(s.merchantId))).body).toEqual([]);
    });

    it('quay về bản cũ rồi xuất bản: số phiên bản nối tiếp số lớn nhất, không phải bản đang chạy + 1', async () => {
      const s = await newShop();
      const { revision } = await draft(s);
      await release(s, { revision }).expect(201);
      await release(s, { revision }).expect(201);
      await http.post(`/v1/manage/apps/${s.appId}/releases/1/rollback`).set(as(s.merchantId)).expect(200);
      expect((await release(s, { revision }).expect(201)).body.version).toBe(3);
    });
  });

  it('lịch sử phiên bản và rollback', async () => {
    const { merchantId, appId } = await newShop();
    const d = (await http.get(`/v1/manage/apps/${appId}/draft`).set(as(merchantId))).body;
    await publishDraft(http, appId, as(merchantId));
    const c = structuredClone(d.config);
    c.theme.primaryColor = '#111111';
    await http.put(`/v1/manage/apps/${appId}/draft`).set(as(merchantId)).send({ revision: 1, config: c }).expect(200);
    await publishDraft(http, appId, as(merchantId));

    const list = await http.get(`/v1/manage/apps/${appId}/releases`).set(as(merchantId)).expect(200);
    expect(list.body.map((r: any) => [r.version, r.published])).toEqual([
      [2, true],
      [1, false],
    ]);

    await http.post(`/v1/manage/apps/${appId}/releases/1/rollback`).set(as(merchantId)).expect(200);
    const l = await http.get('/v1/public/miniapp-launch').query({ merchantId }).expect(200);
    expect(l.body.app.releaseVersion).toBe(1);
    expect(l.body.config.theme.primaryColor).toBe('#1677ff');
    await http.post(`/v1/manage/apps/${appId}/releases/9/rollback`).set(as(merchantId)).expect(404);
  });

  it('đọc cấu hình một phiên bản (để so với bản nháp trước khi xuất bản); không đọc được của shop khác', async () => {
    const a = await newShop('Shop A');
    const b = await newShop('Shop B');
    const d = (await http.get(`/v1/manage/apps/${a.appId}/draft`).set(as(a.merchantId))).body;
    await publishDraft(http, a.appId, as(a.merchantId));
    const r = await http.get(`/v1/manage/apps/${a.appId}/releases/1`).set(as(a.merchantId)).expect(200);
    expect(r.body).toMatchObject({ version: 1, published: true, config: d.config });
    await http.get(`/v1/manage/apps/${a.appId}/releases/9`).set(as(a.merchantId)).expect(404);
    await http.get(`/v1/manage/apps/${a.appId}/releases/abc`).set(as(a.merchantId)).expect(400);
    // Shop B gọi bằng appId của shop A: RLS không cho thấy.
    await http.get(`/v1/manage/apps/${a.appId}/releases/1`).set(as(b.merchantId)).expect(404);
  });

  it('đầu vào sai định dạng và thiếu đăng nhập', async () => {
    const { appId, merchantId } = await newShop();
    await http.get(`/v1/manage/apps/${appId}/draft`).expect(401);
    await http.get(`/v1/manage/apps/${appId}/draft`).set({ ...as(merchantId), 'x-merchant-id': 'abc' }).expect(400);
    await http.get(`/v1/manage/apps/not-a-uuid/draft`).set(as(merchantId)).expect(400);
    await http.get('/v1/public/miniapp-launch').query({ merchantId: "1' OR '1'='1" }).expect(400);
    await http.get('/v1/public/miniapp-launch').expect(400);
  });
});
