import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import request from 'supertest';
import { TEST_DB_ADMIN_URL, addMember, createTestApp, publishDraft, registerShop, resetDb, unlimitedShops, type Shop } from './helpers';

/** S169: đổi mẫu chỉ đụng bản nháp giao diện, quay lại được, và không chạm cửa hàng khác. */
describe('Đổi mẫu cho cửa hàng đang có', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  beforeEach(resetDb);
  afterAll(async () => app.close());

  const base = (s: Shop) => `/v1/manage/apps/${s.appId}/draft`;
  const draft = async (s: Shop) => (await http.get(base(s)).set(s.h).expect(200)).body;
  const switchTo = (s: Shop, revision: number, templateSlug: string, h = s.h) => http.post(`${base(s)}/template`).set(h).send({ revision, templateSlug });
  const restore = (s: Shop, revision: number, h = s.h) => http.post(`${base(s)}/template/restore`).set(h).send({ revision });
  const product = (s: Shop) => http.post('/v1/manage/content/product').set(s.h).send({ title: 'Cơm tấm', data: { price: 45000 } }).expect(201);
  const launch = async (s: Shop) => (await http.get('/v1/public/miniapp-launch').query({ merchantId: s.merchantId }).expect(200)).body;
  const admin = async (sql: string, params: unknown[]) => {
    const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await c.connect();
    await c.query(sql, params).finally(() => c.end());
  };

  it('đổi màu và bố cục trong bản nháp; nội dung và bản khách đang thấy giữ nguyên', async () => {
    const s = await registerShop(http, 'Quán Cô Ba');
    await product(s);
    await publishDraft(http, s.appId, s.h);
    const [before, items, live] = [await draft(s), (await http.get('/v1/manage/content/product').set(s.h)).body, await launch(s)];
    expect(before).toMatchObject({ templateId: null, restorable: false });

    const seen = (await http.get(`${base(s)}/template/fnb`).set(s.h).expect(200)).body;
    expect(await draft(s)).toEqual(before);

    const after = (await switchTo(s, before.revision, 'fnb').expect(200)).body;
    expect(after).toMatchObject({ revision: before.revision + 1, templateId: 'fnb', restorable: true });
    expect(after.config).toEqual(seen.config);
    expect(after.config.theme.primaryColor).toBe('#b4451f');
    expect(after.config.pages.home.blocks[0].props.title).toBe('Quán Cô Ba');
    expect(await draft(s)).toEqual(after);
    expect((await http.get('/v1/manage/content/product').set(s.h)).body).toEqual(items);
    expect(await launch(s)).toEqual(live);
  });

  it('chữ theo ngành (S284): shop đang bán không nhận lời của mẫu; shop tạo mới từ mẫu nhận đủ', async () => {
    type Block = { type: string; props: Record<string, unknown> };
    const blocks = (d: { config: { pages: { home: { blocks: Block[] } } } }) => d.config.pages.home.blocks;
    const plain = { title: 'Bạn cần hỏi thêm?', subtitle: 'Nhắn cửa hàng để được tư vấn.' };

    const goods = await registerShop(http, 'Tạp hóa Cô Ba');
    await product(goods);
    const clinic = (await switchTo(goods, (await draft(goods)).revision, 'phong-kham-nang-am').expect(200)).body;
    expect(blocks(clinic).find((b) => b.type === 'cta')!.props).toMatchObject(plain);
    expect(JSON.stringify(clinic.config)).not.toContain('phòng khám');

    const services = await registerShop(http, 'Tiệm gội');
    await http.post('/v1/manage/content/service').set(services.h).send({ title: 'Gội đầu', data: { price: 80000, durationMin: 45 } }).expect(201);
    const house = (await switchTo(services, (await draft(services)).revision, 'dat-lanh').expect(200)).body;
    expect(blocks(house).map((b) => b.type)).not.toContain('benefits');
    expect(blocks(house).find((b) => b.type === 'cta')!.props).toMatchObject(plain);

    await unlimitedShops(goods.userId);
    const created = (await http.post('/v1/manage/shops').set(goods.h).send({ shopName: 'Nhà đẹp', templateSlug: 'dat-lanh' }).expect(201)).body;
    const fresh = blocks((await http.get(`/v1/manage/apps/${created.appId}/draft`).set({ ...goods.h, 'x-merchant-id': created.id }).expect(200)).body);
    const source = (await http.get('/v1/public/templates/dat-lanh').expect(200)).body.config.pages.home.blocks as Block[];
    for (const type of ['benefits', 'cta']) expect(fresh.find((b) => b.type === type)).toEqual(source.find((b) => b.type === type));
  });

  it('mẫu có lối tắt tới bài viết (S440): shop trống không nhận lối tắt tới bài chưa có', async () => {
    const s = await registerShop(http, 'Trường mới');
    const seen = (await http.get(`${base(s)}/template/truong-ban-mai`).set(s.h).expect(200)).body;
    const after = (await switchTo(s, (await draft(s)).revision, 'truong-ban-mai').expect(200)).body;
    expect(after.config).toEqual(seen.config);
    const items = after.config.pages.home.blocks.find((b: { type: string }) => b.type === 'quick_actions').props.items;
    expect(items.map((i: { label: string }) => i.label)).toEqual(['Thông báo', 'Xin nghỉ', 'Lịch hẹn']);
    expect(JSON.stringify(after.config)).not.toContain('"post"');
  });

  it('nhập dữ liệu từ mẫu: thêm hàng mẫu ở trạng thái ẩn, hàng cũ giữ nguyên, khách không thấy', async () => {
    const s = await registerShop(http, 'Quán Cô Ba');
    await product(s);
    await publishDraft(http, s.appId, s.h);
    const before = await draft(s);
    const [items, live] = [(await http.get('/v1/manage/content/product').set(s.h)).body, await launch(s)];

    const after = (await http.post(`${base(s)}/template`).set(s.h).send({ revision: before.revision, templateSlug: 'fnb', importSample: true }).expect(200)).body;
    expect(after).toMatchObject({ templateId: 'fnb', restorable: true });

    const now = (await http.get('/v1/manage/content/product').set(s.h).expect(200)).body as { title: string; visible: boolean }[];
    expect(now.length).toBeGreaterThan(items.length);
    expect(now.filter((p) => items.some((o: { id: string }) => o.id === (p as unknown as { id: string }).id))).toHaveLength(items.length);
    const added = now.filter((p) => !items.some((o: { id: string }) => o.id === (p as unknown as { id: string }).id));
    expect(added.every((p) => p.visible === false)).toBe(true);
    expect(await launch(s)).toEqual(live);
  });

  it('không tick nhập dữ liệu: kho giữ nguyên; importSample sai kiểu bị từ chối', async () => {
    const s = await registerShop(http);
    const before = await draft(s);
    const items = (await http.get('/v1/manage/content/product').set(s.h)).body;
    await http.post(`${base(s)}/template`).set(s.h).send({ revision: before.revision, templateSlug: 'fnb', importSample: 'yes' }).expect(400);
    await switchTo(s, before.revision, 'fnb').expect(200);
    expect((await http.get('/v1/manage/content/product').set(s.h)).body).toEqual(items);
  });

  it('quay lại đúng giao diện trước lần đổi đầu tiên, rồi không còn gì để quay lại', async () => {
    const s = await registerShop(http);
    const before = await draft(s);
    const one = (await switchTo(s, before.revision, 'fnb').expect(200)).body;
    const two = (await switchTo(s, one.revision, 'spa').expect(200)).body;
    const back = (await restore(s, two.revision).expect(200)).body;
    expect(back).toMatchObject({ config: before.config, templateId: null, restorable: false });
    expect((await restore(s, back.revision).expect(409)).body.code).toBe('NOTHING_TO_RESTORE');
  });

  it('lưu lại đúng giao diện cũ (nút Hoàn tác) cũng là quay lại mẫu cũ', async () => {
    const s = await registerShop(http);
    const before = await draft(s);
    const after = (await switchTo(s, before.revision, 'fnb').expect(200)).body;
    const saved = (await http.put(base(s)).set(s.h).send({ revision: after.revision, config: before.config }).expect(200)).body;
    expect(saved).toMatchObject({ templateId: null, restorable: false });
  });

  it('xuất bản xong thì bỏ giao diện cũ và khách thấy mẫu mới', async () => {
    const s = await registerShop(http);
    await switchTo(s, (await draft(s)).revision, 'fnb').expect(200);
    await publishDraft(http, s.appId, s.h);
    expect(await draft(s)).toMatchObject({ templateId: 'fnb', restorable: false });
    expect((await launch(s)).config.theme.primaryColor).toBe('#b4451f');
  });

  it('bản nháp đã đổi ở nơi khác: 409 và không ghi gì; hai lần bấm cùng lúc chỉ một lần được', async () => {
    const s = await registerShop(http);
    const before = await draft(s);
    expect((await switchTo(s, before.revision + 5, 'fnb').expect(409)).body.code).toBe('REVISION_CONFLICT');
    expect(await draft(s)).toEqual(before);
    const both = await Promise.all([switchTo(s, before.revision, 'fnb'), switchTo(s, before.revision, 'spa')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const now = await draft(s);
    expect((await restore(s, now.revision + 1).expect(409)).body.code).toBe('REVISION_CONFLICT');
  });

  it('từ chối mẫu lạ, dữ liệu sai, chưa đăng nhập và nhân viên', async () => {
    const s = await registerShop(http);
    const { revision } = await draft(s);
    await switchTo(s, revision, 'khong-co').expect(404);
    await switchTo(s, revision, '../x').expect(400);
    await http.post(`${base(s)}/template`).set(s.h).send({ templateSlug: 'fnb' }).expect(400);
    await http.post(`${base(s)}/template/restore`).set(s.h).send({}).expect(400);
    await http.post(`${base(s)}/template`).send({ revision, templateSlug: 'fnb' }).expect(401);

    const staff = await registerShop(http);
    await addMember(s.merchantId, staff.userId, 'STAFF');
    const h = { ...staff.h, 'x-merchant-id': s.merchantId };
    await switchTo(s, revision, 'fnb', h).expect(403);
    await restore(s, revision, h).expect(403);
    await http.get(`${base(s)}/template/fnb`).set(h).expect(403);
  });

  it('gói hết hạn: không đổi được mẫu', async () => {
    const s = await registerShop(http);
    const { revision } = await draft(s);
    await admin(`UPDATE merchants SET plan_expires_at = now() - interval '1 day' WHERE id = $1`, [s.merchantId]);
    expect((await switchTo(s, revision, 'fnb').expect(402)).body.code).toBe('PLAN_EXPIRED');
    await restore(s, revision).expect(402);
  });

  it('chéo tenant: shop khác không xem thử, đổi hay quay lại được', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await switchTo(a, (await draft(a)).revision, 'fnb').expect(200);
    const before = await draft(a);
    const mine = await draft(b);
    await http.get(`${base(a)}/template/spa`).set(b.h).expect(404);
    await switchTo(a, before.revision, 'spa', b.h).expect(404);
    await restore(a, before.revision, b.h).expect(404);
    const forged = { ...b.h, 'x-merchant-id': a.merchantId };
    await switchTo(a, before.revision, 'spa', forged).expect(403);
    await restore(a, before.revision, forged).expect(403);
    expect(await draft(a)).toEqual(before);
    expect(await draft(b)).toEqual(mine);
  });

  it('hàng của shop khác không ảnh hưởng cách ghép mẫu', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await product(a);
    const config = (await http.get(`${base(b)}/template/spa`).set(b.h).expect(200)).body.config;
    expect(config.pages.home.blocks.map((x: { type: string }) => x.type)).toContain('service_grid');
  });

  it('ảnh chỉ còn trong giao diện cũ thì không bị dọn, xuất bản xong mới dọn được', async () => {
    const s = await registerShop(http);
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const m = (await http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(png).expect(201)).body;
    const d = await draft(s);
    d.config.pages.home.background = { kind: 'image', url: m.url.replace('http:', 'https:') };
    const saved = (await http.put(base(s)).set(s.h).send({ revision: d.revision, config: d.config }).expect(200)).body;
    const after = (await switchTo(s, saved.revision, 'fnb').expect(200)).body;
    expect(JSON.stringify(after.config)).not.toContain(m.id);
    expect((await http.post('/v1/manage/media/cleanup?dryRun=false').set(s.h).expect(201)).body.deleted).toBe(0);
    await http.delete(`/v1/manage/media/${m.id}`).set(s.h).expect(409);
    await publishDraft(http, s.appId, s.h);
    await http.delete(`/v1/manage/media/${m.id}`).set(s.h).expect(204);
  });
});
