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

    const after = (await switchTo(s, before.revision, 'fnb').expect(200)).body;
    expect(after).toMatchObject({ revision: before.revision + 1, templateId: 'fnb', restorable: true });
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

  type Item = { id: string; title: string; visible: boolean; staged: string | null; imageId: string | null; parentId: string | null; data: Record<string, unknown> };
  const items = async (s: Shop, kind: string): Promise<Item[]> => (await http.get(`/v1/manage/content/${kind}`).set(s.h).expect(200)).body;
  const add = async (s: Shop, kind: string, body: object): Promise<Item> => (await http.post(`/v1/manage/content/${kind}`).set(s.h).send(body).expect(201)).body;
  const change = async (s: Shop, templateSlug: string, opts: object) => (await http.post(`${base(s)}/template`).set(s.h).send({ revision: (await draft(s)).revision, templateSlug, ...opts }).expect(200)).body;
  const live = async (s: Shop) => (await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body;
  const previewToken = async (s: Shop) => (await http.post(`/v1/manage/apps/${s.appId}/preview-token`).set(s.h).expect(200)).body.token as string;
  const seen = async (s: Shop) => (await http.get('/v1/public/content').query({ merchantId: s.merchantId, preview: await previewToken(s) }).expect(200)).body;
  const names = (list: { name?: string; title?: string }[]) => list.map((x) => x.name ?? x.title);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const upload = async (s: Shop) => (await http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(png).expect(201)).body;
  const media = async (s: Shop) => ((await http.get('/v1/manage/media').set(s.h).expect(200)).body.items as { id: string }[]).map((x) => x.id);

  type Action = { label: string; link: { kind: string; page?: string; id?: string } };
  const actions = (d: { config: { pages: { home: { blocks: { type: string; props: { items: Action[] } }[] } } } }) => d.config.pages.home.blocks.find((b) => b.type === 'quick_actions')!.props.items;
  const linkOf = (d: Parameters<typeof actions>[0], label: string) => actions(d).find((i) => i.label === label)!.link;

  it('mẫu có lối tắt tới bài viết (S440): không nhập demo thì shop trống không nhận lối tắt tới bài chưa có', async () => {
    const s = await registerShop(http, 'Trường mới');
    const after = await change(s, 'truong-ban-mai', {});
    expect(actions(after).map((i) => i.label)).toEqual(['Thông báo', 'Xin nghỉ', 'Lịch hẹn']);
    expect(JSON.stringify(after.config)).not.toContain('"post"');
    // Bỏ dữ liệu cũ mà không nhập demo: giao diện như cửa hàng mới, lối tắt mở trang Tin tức.
    const s2 = await registerShop(http, 'Trường mới');
    expect(linkOf(await change(s2, 'truong-ban-mai', { clearOld: true }), 'Thực đơn tuần')).toEqual({ kind: 'page', page: 'news' });
  });

  it.each([true, false])('nhập demo (S440), bỏ dữ liệu cũ = %s: lối tắt mở đúng bài vừa nhập, khách mở được sau khi xuất bản', async (clearOld) => {
    const s = await registerShop(http, 'Trường mới');
    const after = await change(s, 'truong-ban-mai', { clearOld, importSample: true });
    const menu = (await items(s, 'post')).find((p) => p.title === 'Thực đơn tuần')!;
    expect(linkOf(after, 'Thực đơn tuần')).toEqual({ kind: 'post', id: menu.id });
    const open = (preview?: string) => http.get(`/v1/public/posts/${menu.id}`).query({ merchantId: s.merchantId, ...(preview ? { preview } : {}) });
    await open(await previewToken(s)).expect(200);
    await publishDraft(http, s.appId, s.h);
    expect((await open().expect(200)).body.title).toBe('Thực đơn tuần');
  });

  it('đổi mẫu lần nữa (S440): lối tắt tới bài demo cũ theo sang bài mới cùng tên, không còn bài thì mở trang Tin tức', async () => {
    const s = await registerShop(http, 'Trường mới');
    const first = linkOf(await change(s, 'truong-ban-mai', { importSample: true }), 'Thực đơn tuần');
    const again = linkOf(await change(s, 'truong-ban-mai', { importSample: true }), 'Thực đơn tuần');
    expect(again).toEqual({ kind: 'post', id: (await items(s, 'post')).find((p) => p.title === 'Thực đơn tuần')!.id });
    expect(again).not.toEqual(first);
    const last = await change(s, 'fnb', {});
    expect(await items(s, 'post')).toEqual([]);
    expect(JSON.stringify(last.config)).not.toContain('"post"');
  });

  it('thêm demo: chỉ bản xem trước thấy; xuất bản thì khách thấy, hàng cũ giữ nguyên', async () => {
    const s = await registerShop(http, 'Quán Cô Ba');
    await product(s);
    await publishDraft(http, s.appId, s.h);
    const [before, opened] = [await live(s), await launch(s)];

    const after = await change(s, 'fnb', { importSample: true });
    expect(after).toMatchObject({ templateId: 'fnb', restorable: true, staged: { remove: 0 } });
    expect(after.staged.add).toBeGreaterThan(0);
    expect(await live(s)).toEqual(before);
    expect(await launch(s)).toEqual(opened);

    const demo = (await items(s, 'product')).filter((p) => p.staged === 'add');
    expect(demo.length).toBeGreaterThan(0);
    expect(demo.every((p) => p.visible)).toBe(true);
    expect(names((await seen(s)).products).sort()).toEqual(['Cơm tấm', ...demo.map((p) => p.title)].sort());
    // Trang chi tiết: khách chưa mở được, mã xem thử mở được.
    await http.get(`/v1/public/products/${demo[0]!.id}`).query({ merchantId: s.merchantId }).expect(404);
    await http.get(`/v1/public/products/${demo[0]!.id}`).query({ merchantId: s.merchantId, preview: await previewToken(s) }).expect(200);

    await publishDraft(http, s.appId, s.h);
    expect(names((await live(s)).products).sort()).toEqual(['Cơm tấm', ...demo.map((p) => p.title)].sort());
    expect(await draft(s)).toMatchObject({ restorable: false, staged: { add: 0, remove: 0 } });
  });

  it('sửa hàng demo trong lúc chờ: khách vẫn không thấy; món đã tắt thì xuất bản xong vẫn ẩn', async () => {
    const s = await registerShop(http);
    await publishDraft(http, s.appId, s.h);
    const before = await live(s);
    await change(s, 'fnb', { importSample: true });
    const [one, two, three] = (await items(s, 'product')).filter((p) => p.staged === 'add');
    const send = (p: Item, visible: boolean, title: string) => ({ title, data: p.data, imageId: p.imageId, parentId: p.parentId, visible, sortOrder: 0 });
    expect((await http.put(`/v1/manage/content/product/${one!.id}`).set(s.h).send(send(one!, true, 'Món của tôi')).expect(200)).body).toMatchObject({ visible: true, staged: 'add' });
    expect((await http.put(`/v1/manage/content/product/${two!.id}`).set(s.h).send(send(two!, false, 'Món tắt')).expect(200)).body).toMatchObject({ visible: false, staged: 'add' });
    // Đổi nhanh trạng thái từ danh sách: tắt rồi bật lại vẫn là hàng chờ.
    const status = (p: Item, value: string) => http.put(`/v1/manage/products/${p.id}/status`).set(s.h).send({ status: value }).expect(200);
    expect((await status(three!, 'draft')).body).toMatchObject({ visible: false, staged: 'add' });
    expect((await status(three!, 'published')).body).toMatchObject({ visible: true, staged: 'add' });
    expect(await live(s)).toEqual(before);
    expect(names((await seen(s)).products)).toContain('Món của tôi');
    expect(names((await seen(s)).products)).not.toContain('Món tắt');

    await publishDraft(http, s.appId, s.h);
    const shown = names((await live(s)).products);
    expect(shown).toEqual(expect.arrayContaining(['Món của tôi', three!.title]));
    expect(shown).not.toContain('Món tắt');
    expect((await items(s, 'product')).find((p) => p.title === 'Món tắt')).toMatchObject({ visible: false, staged: null });
  });

  it('bỏ hàng demo vào thùng rác trong lúc chờ: xuất bản không làm nó hiện lại', async () => {
    const s = await registerShop(http);
    await change(s, 'fnb', { importSample: true });
    const demo = (await items(s, 'product'))[0]!;
    await http.put(`/v1/manage/products/${demo.id}/status`).set(s.h).send({ status: 'trash' }).expect(200);
    await publishDraft(http, s.appId, s.h);
    expect(names((await live(s)).products)).not.toContain(demo.title);
  });

  it('bỏ dữ liệu cũ: khách vẫn thấy cho tới khi xuất bản, rồi sản phẩm vào thùng rác, thứ khác xóa hẳn', async () => {
    const s = await registerShop(http, 'Quán Cô Ba');
    const [goodsImage, bannerImage] = [await upload(s), await upload(s)];
    const category = await add(s, 'category', { title: 'Cơm nhà', data: {} });
    await add(s, 'product', { title: 'Cơm tấm', data: { price: 45000 }, parentId: category.id, imageId: goodsImage.id });
    await add(s, 'banner', { title: 'Khai trương', data: {}, imageId: bannerImage.id });
    await add(s, 'branch', { title: 'Quận 1', data: { address: '1 Lê Lợi' } });
    await publishDraft(http, s.appId, s.h);
    const [before, opened] = [await live(s), await launch(s)];

    const after = await change(s, 'fnb', { clearOld: true, importSample: true });
    expect(after.staged.remove).toBe(4);
    expect(after.config.pages.home.blocks[0].props.title).toBe('Quán Cô Ba');
    expect(await live(s)).toEqual(before);
    expect(await launch(s)).toEqual(opened);
    const preview = await seen(s);
    expect(names(preview.products)).not.toContain('Cơm tấm');
    expect(preview.products.length).toBeGreaterThan(0);
    expect(preview.branches).toEqual([]);

    // Hàng thêm trong lúc chờ không bị gỡ theo, kể cả khi nằm trong danh mục cũ.
    await add(s, 'product', { title: 'Món mới', data: { price: 30000 }, parentId: category.id });
    await publishDraft(http, s.appId, s.h);
    const now = await live(s);
    expect(names(now.products)).toContain('Món mới');
    expect(names(now.products)).not.toContain('Cơm tấm');
    expect(names(now.categories)).not.toContain('Cơm nhà');
    expect(now.branches).toEqual([]);
    expect((await http.get('/v1/manage/products/trash').set(s.h).expect(200)).body.map((p: Item) => p.title)).toEqual(['Cơm tấm']);
    expect((await items(s, 'product')).find((p) => p.title === 'Món mới')).toMatchObject({ parentId: null, visible: true });
    const left = await media(s);
    expect(left).toContain(goodsImage.id);
    expect(left).not.toContain(bannerImage.id);
  });

  it('quay lại: bỏ hàng demo cùng ảnh của mẫu, trả lại hàng cũ, giữ ảnh chủ shop tải lên', async () => {
    const s = await registerShop(http);
    await product(s);
    const [before, content] = [await draft(s), await items(s, 'product')];
    const after = await change(s, 'fnb', { clearOld: true, importSample: true });
    const mine = await upload(s);
    const demo = (await items(s, 'product')).find((p) => p.staged === 'add')!;
    await http.put(`/v1/manage/content/product/${demo.id}`).set(s.h).send({ title: demo.title, data: demo.data, imageId: mine.id, parentId: demo.parentId, visible: true, sortOrder: 0 }).expect(200);
    const back = (await restore(s, after.revision).expect(200)).body;
    expect(back).toMatchObject({ config: before.config, templateId: null, restorable: false, staged: { add: 0, remove: 0 } });
    expect(await items(s, 'product')).toEqual(content);
    expect(await items(s, 'category')).toEqual([]);
    expect(await media(s)).toEqual([mine.id]);
  });

  it('đổi tiếp mẫu khác: thay hàng demo cũ, không chồng lên; giữ lại hàng cũ thì có lại khối của shop', async () => {
    const s = await registerShop(http, 'Quán Cô Ba');
    await product(s);
    await change(s, 'fnb', { clearOld: true, importSample: true });
    const first = (await items(s, 'product')).filter((p) => p.staged === 'add').map((p) => p.id);
    const direct = await registerShop(http, 'Quán Cô Ba');
    await product(direct);
    const plain = await change(direct, 'spa', {});

    const after = await change(s, 'spa', {});
    expect(after.staged).toEqual({ add: 0, remove: 0 });
    expect(after.config).toEqual(plain.config);
    expect((await items(s, 'product')).map((p) => p.title)).toEqual(['Cơm tấm']);
    expect(first.length).toBeGreaterThan(0);
    expect(await media(s)).toEqual([]);
  });

  it('thử nhiều mẫu liên tiếp (S464): kết quả như chọn mẫu cuối ngay từ đầu, không còn lối tắt và chữ của mẫu trước', async () => {
    const direct = await registerShop(http, 'Trường mới');
    const tried = await registerShop(http, 'Trường mới');
    const food = await change(direct, 'fnb', {});
    await change(tried, 'truong-ban-mai', {});
    expect((await change(tried, 'fnb', {})).config).toEqual(food.config);

    // Không demo rồi có demo: lối tắt tới bài viết quay lại.
    const menu = linkOf(await change(tried, 'truong-ban-mai', { importSample: true }), 'Thực đơn tuần');
    expect(menu).toEqual({ kind: 'post', id: (await items(tried, 'post')).find((p) => p.title === 'Thực đơn tuần')!.id });
  });

  it('đổi mẫu lần nữa (S464): bỏ phần sửa ở lần thử trước, giữ giao diện của shop; quay lại vẫn về bản gốc', async () => {
    const s = await registerShop(http, 'Quán Cô Ba');
    await product(s);
    const start = await draft(s);
    const mine = structuredClone(start.config);
    mine.pages.home.blocks[0].props.subtitle = 'Cơm nhà mỗi ngày';
    const before = (await http.put(base(s)).set(s.h).send({ revision: start.revision, config: mine }).expect(200)).body;

    const first = await change(s, 'spa', {});
    const edited = structuredClone(first.config);
    edited.pages.home.blocks[0].props.subtitle = 'Sửa lúc thử mẫu';
    await http.put(base(s)).set(s.h).send({ revision: first.revision, config: edited }).expect(200);
    const second = await change(s, 'fnb', {});
    expect(second.config.pages.home.blocks[0].props.subtitle).toBe('Cơm nhà mỗi ngày');
    expect((await restore(s, second.revision).expect(200)).body.config).toEqual(before.config);
  });

  it('hoàn tác bằng tay rồi gắn liên kết tới bài demo (S440): đổi mẫu tiếp thì liên kết không trỏ tới bài đã xóa', async () => {
    const s = await registerShop(http, 'Trường mới');
    const before = await draft(s);
    const switched = await change(s, 'truong-ban-mai', { importSample: true });
    const undone = (await http.put(base(s)).set(s.h).send({ revision: switched.revision, config: before.config }).expect(200)).body;
    expect(undone.templateId).toBe(null);
    const [post] = await items(s, 'post');
    const linked = structuredClone(undone.config);
    linked.pages.home.blocks.push({ id: 'mine', type: 'cta', variant: 'card', hidden: false, props: { title: 'Xem tin', buttonLabel: 'Xem', link: { kind: 'post', id: post!.id } } });
    await http.put(base(s)).set(s.h).send({ revision: undone.revision, config: linked }).expect(200);
    const after = await change(s, 'fnb', {});
    expect(JSON.stringify(after.config)).not.toContain(post!.id);
    expect(after.config.pages.home.blocks.find((b: { id: string }) => b.id === 'mine').props.link).toEqual({ kind: 'page', page: 'news' });
  });

  it('không tick gì: kho giữ nguyên; tùy chọn sai kiểu bị từ chối', async () => {
    const s = await registerShop(http);
    await product(s);
    const [before, content] = [await draft(s), await items(s, 'product')];
    for (const bad of [{ importSample: 'yes' }, { clearOld: 1 }]) {
      await http.post(`${base(s)}/template`).set(s.h).send({ revision: before.revision, templateSlug: 'fnb', ...bad }).expect(400);
    }
    expect(await change(s, 'fnb', {})).toMatchObject({ staged: { add: 0, remove: 0 } });
    expect(await items(s, 'product')).toEqual(content);
  });

  it('hết hạn mức: không đổi gì; bỏ dữ liệu cũ thì hàng cũ nhường chỗ', async () => {
    const s = await registerShop(http);
    await admin(
      `INSERT INTO content_items (id, merchant_id, kind, title, data) SELECT gen_random_uuid(), $1, 'banner', 'B' || n, '{}' FROM generate_series(1, 200) n`,
      [s.merchantId],
    );
    const before = await draft(s);
    const r = await http.post(`${base(s)}/template`).set(s.h).send({ revision: before.revision, templateSlug: 'fnb', importSample: true }).expect(422);
    expect(r.body.code).toBe('LIMIT_REACHED');
    expect(await draft(s)).toEqual(before);
    expect(await media(s)).toEqual([]);
    expect((await change(s, 'fnb', { clearOld: true, importSample: true })).staged.remove).toBe(200);
  });

  it('không chuyển hàng đang bán vào danh mục chờ xuất bản', async () => {
    const s = await registerShop(http);
    const mine = (await product(s)).body as Item;
    await change(s, 'fnb', { importSample: true });
    const pending = (await items(s, 'category')).find((x) => x.staged === 'add')!;
    const r = await http.put(`/v1/manage/content/product/${mine.id}`).set(s.h).send({ title: 'Cơm tấm', data: { price: 45000 }, parentId: pending.id }).expect(400);
    expect(JSON.stringify(r.body)).toContain('đang chờ xuất bản');
  });

  it('file CSV bỏ qua hàng demo đang chờ', async () => {
    const s = await registerShop(http);
    await product(s);
    await change(s, 'fnb', { importSample: true });
    const demo = (await items(s, 'product')).find((p) => p.staged === 'add')!;
    const r = await http.post('/v1/manage/products/import').set(s.h).send({ csv: `Tên sản phẩm;Giá bán\n${demo.title};1000`, apply: true });
    expect(r.body).toMatchObject({ applied: true, created: 1, updated: 0 });
    expect((await items(s, 'product')).find((p) => p.id === demo.id)).toEqual(demo);
  });

  it('tạo cửa hàng mới: không gửi lựa chọn thì có nội dung mẫu, bỏ tick thì kho trống', async () => {
    const s = await registerShop(http);
    await unlimitedShops(s.userId);
    const create = async (extra: object) => {
      const made = (await http.post('/v1/manage/shops').set(s.h).send({ shopName: 'Quán mới', templateSlug: 'fnb', ...extra }).expect(201)).body;
      const h = { ...s.h, 'x-merchant-id': made.id };
      return { made, products: (await http.get('/v1/manage/content/product').set(h).expect(200)).body as Item[], media: (await http.get('/v1/manage/media').set(h).expect(200)).body.items as unknown[] };
    };
    const full = await create({});
    expect(full.products.length).toBeGreaterThan(0);
    expect(full.products.every((p) => p.visible && p.staged === null)).toBe(true);
    const empty = await create({ importSample: false });
    expect([empty.products, empty.media]).toEqual([[], []]);
  });

  it('chéo tenant: đổi và xuất bản ở shop này không đụng nội dung chờ của shop khác', async () => {
    const a = await registerShop(http, 'A');
    const b = await registerShop(http, 'B');
    await product(b);
    await change(b, 'fnb', { clearOld: true, importSample: true });
    const waiting = [await draft(b), await items(b, 'product')];
    await change(a, 'spa', { clearOld: true, importSample: true });
    await publishDraft(http, a.appId, a.h);
    await change(a, 'fnb', {});
    expect([await draft(b), await items(b, 'product')]).toEqual(waiting);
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
    const { config } = (await switchTo(b, (await draft(b)).revision, 'spa').expect(200)).body;
    expect(config.pages.home.blocks.map((x: { type: string }) => x.type)).toContain('service_grid');
  });

  it('ảnh chỉ còn trong giao diện cũ thì không bị dọn, xuất bản xong mới dọn được', async () => {
    const s = await registerShop(http);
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
