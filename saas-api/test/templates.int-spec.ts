import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { PublicContent, TemplateDetails, validateAppConfig, type TemplateView } from '@saas/schema';
import request from 'supertest';
import { sniffImage } from '../src/content/media.service';
import { TEMPLATES, templateContent } from '../src/templates/catalog';
import { addMember, appRoleClient, createTestApp, limitShops, registerShop, unlimitedShops, resetDb, TEST_PUBLIC_URL, verifyEmail, publishDraft } from './helpers';

describe('Kho mẫu', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await app.close();
  });

  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const list = async (h: Record<string, string>, kind: string) => (await http.get(`/v1/manage/content/${kind}`).set(h).expect(200)).body;
  const pathOf = (url: string) => url.replace(TEST_PUBLIC_URL, '');

  it('xem được kho mẫu và ảnh mà không cần đăng nhập', async () => {
    const r = await http.get('/v1/public/templates').expect(200);
    const views = r.body as TemplateView[];
    expect(views.map((v) => v.slug)).toEqual(TEMPLATES.map((t) => t.slug));
    for (const v of views) {
      expect(validateAppConfig(v.config).ok).toBe(true);
      expect(PublicContent.safeParse(v.content).success).toBe(true);
      const img = await http.get(pathOf(v.content.banners[0]!.imageUrl!)).expect(200);
      expect(img.headers['content-type']).toBe('image/jpeg');
    }
    await http.get('/v1/public/templates/khong-co').expect(404);
    await http.get('/v1/public/templates/spa/images/999').expect(404);
    await http.get('/v1/public/templates/spa/images/-1').expect(404);
  });

  it('ảnh xem mẫu: máy nhận WebP được bản nhẹ, đường dẫn có dấu nội dung thì giữ một năm (S460)', async () => {
    const { body } = await http.get('/v1/public/templates/tu-do').expect(200);
    const path = pathOf(body.content.banners[0].imageUrl);
    const webp = await http.get(path).set('accept', 'image/avif,image/webp,*/*;q=0.8').expect(200);
    const jpg = await http.get(path).set('accept', '*/*').expect(200);
    expect(sniffImage(webp.body as Buffer)).toBe('image/webp');
    expect(webp.headers['content-type']).toBe('image/webp');
    expect(sniffImage(jpg.body as Buffer)).toBe('image/jpeg');
    expect((webp.body as Buffer).length).toBeLessThan((jpg.body as Buffer).length);
    for (const r of [webp, jpg]) {
      expect(r.headers.vary).toMatch(/Accept/);
      expect(r.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    }
    // Dấu cũ hoặc không có dấu: chỉ giữ một giờ, để không giữ nhầm ảnh cũ.
    for (const old of ['', '?v=photo3']) {
      const r = await http.get(`${path.split('?')[0]}${old}`).expect(200);
      expect(r.headers['cache-control']).toBe('public, max-age=3600');
    }
  });

  it('xem một mẫu có mô tả sản phẩm và nội dung bài để Mini App mở trang chi tiết; danh sách thì không (S336)', async () => {
    const list = (await http.get('/v1/public/templates').expect(200)).body as TemplateView[];
    expect(list.every((v) => v.details === undefined)).toBe(true);
    for (const t of TEMPLATES) {
      const { body } = await http.get(`/v1/public/templates/${t.slug}`).expect(200);
      const details = TemplateDetails.parse(body.details);
      const productIds = new Set(body.content.products.map((p: { id: string }) => p.id));
      const postIds = new Set(body.content.news.map((n: { id: string }) => n.id));
      expect(Object.keys(details.products).every((id) => productIds.has(id))).toBe(true);
      expect(Object.keys(details.posts).sort()).toEqual([...postIds].sort());
      const described = t.sells === 'services' ? [] : t.items.filter((i) => i.description).map((i) => i.description);
      expect(Object.values(details.products).sort()).toEqual(described.sort());
    }
  });

  it('mẫu Sông Xanh xem trước được tin dự án kèm ảnh', async () => {
    const { body } = await http.get('/v1/public/templates/song-xanh').expect(200);
    expect(body.content.news.map((post: { title: string }) => post.title)).toEqual([
      'Dạo quanh không gian xanh', 'Chuẩn bị khi đi xem căn hộ',
    ]);
    for (const post of body.content.news) await http.get(pathOf(post.imageUrl)).expect(200);
  });

  it.each([...TEMPLATES])('mẫu $slug: đủ ảnh chụp, đúng JPEG, nhẹ và có ghi nguồn', async (t) => {
    const credits = JSON.parse(readFileSync(join(__dirname, '../src/templates/images', t.slug, 'credits.json'), 'utf8'));
    const entries = templateContent(t);
    expect(credits.images.map((c: { file: string }) => c.file)).toEqual(entries.map((e) => `${e.image}.jpg`));
    expect(credits.images.every((c: { source: string }) => c.source.startsWith('https://www.pexels.com/photo/'))).toBe(true);
    for (const e of entries) {
      const img = await http.get(`/v1/public/templates/${t.slug}/images/${e.image}`).expect(200);
      expect(sniffImage(img.body as Buffer)).toBe('image/jpeg');
      expect((img.body as Buffer).length).toBeLessThan(200 * 1024);
    }
  });

  it.each(TEMPLATES.map((t) => t.slug))('đăng ký kèm mẫu %s: có cấu hình, nội dung, ảnh riêng và xuất bản được', async (slug) => {
    const r = await http
      .post('/v1/auth/register')
      .send({ email: 'mau@example.com', password: 'mat-khau-du-dai-1', name: 'Chủ', shopName: 'Tiệm Của Tôi', templateSlug: slug })
      .expect(201);
    await verifyEmail(r.body.user.id); // xuất bản cần email đã xác minh
    const m = r.body.merchants[0];
    const h = { ...auth(r.body.accessToken), 'x-merchant-id': m.id };
    const template = TEMPLATES.find((t) => t.slug === slug)!;

    const draft = (await http.get(`/v1/manage/apps/${m.appId}/draft`).set(h).expect(200)).body;
    expect(draft.config.theme.primaryColor).toBe(template.color);
    expect(draft.config.pages.home.blocks[0].props.title).toBe('Tiệm Của Tôi');

    const items = await list(h, template.sells === 'services' ? 'service' : 'product');
    expect(items.map((i: { title: string }) => i.title)).toEqual(template.items.map((i) => i.title));
    const categories = await list(h, 'category');
    expect(categories).toHaveLength(template.categories.length);
    if (template.sells === 'products') expect(items.every((i: { parentId: string }) => categories.some((c: { id: string }) => c.id === i.parentId))).toBe(true);
    expect(items[0].imageUrl).toContain(`/v1/public/media/${m.id}/`);

    // Chưa xuất bản thì khách chưa thấy gì.
    await http.get(`/v1/public/content?merchantId=${m.id}`).expect(404);
    await publishDraft(http, m.appId, h);
    const live = (await http.get(`/v1/public/content?merchantId=${m.id}`).expect(200)).body;
    expect(live.banners).toHaveLength(1 + (template.moreBanners?.length ?? 0));
    expect(live.promotions).toHaveLength(template.promotions.length);
    await http.get(pathOf(live.banners[0].imageUrl)).expect(200);

    const db = await appRoleClient();
    try {
      await db.query(`SELECT set_config('app.merchant_id', $1, false)`, [m.id]);
      expect((await db.query('SELECT template_id FROM apps')).rows).toEqual([{ template_id: slug }]);
    } finally {
      await db.end();
    }
  });

  it('lối tắt tới bài viết (S440): xem trước và cửa hàng mới mở đúng bài; mỗi cửa hàng một bộ bài riêng', async () => {
    type Item = { label: string; link: { kind: string; id?: string } };
    const posts = (config: TemplateView['config']) =>
      (config.pages.home.blocks.find((b) => b.type === 'quick_actions')!.props as { items: Item[] }).items.filter((i) => i.link.kind === 'post').map((i) => [i.label, i.link.id]);
    const labels = ['Thời khóa biểu', 'Thực đơn tuần'];
    const idsOf = (rows: { id: string; title: string }[]) => labels.map((title) => [title, rows.find((r) => r.title === title)!.id]);

    const { body: view } = await http.get('/v1/public/templates/truong-ban-mai').expect(200);
    expect(posts(view.config)).toEqual(idsOf(view.content.news));
    for (const [, id] of posts(view.config)) expect(view.details.posts[id!]).toContain('Thứ Hai');

    const owner = await registerShop(http, 'Shop cũ');
    await unlimitedShops(owner.userId);
    const seen: string[] = [];
    for (const shopName of ['Trường A', 'Trường B']) {
      const made = (await http.post('/v1/manage/shops').set(auth(owner.accessToken)).send({ shopName, templateSlug: 'truong-ban-mai' }).expect(201)).body;
      const h = { ...auth(owner.accessToken), 'x-merchant-id': made.id };
      const draft = (await http.get(`/v1/manage/apps/${made.appId}/draft`).set(h).expect(200)).body;
      const rows = await list(h, 'post');
      expect(rows).toHaveLength(4);
      expect(posts(draft.config)).toEqual(idsOf(rows));
      await verifyEmail(owner.userId);
      await publishDraft(http, made.appId, h);
      for (const [, id] of posts(draft.config)) {
        const post = (await http.get(`/v1/public/posts/${id}`).query({ merchantId: made.id }).expect(200)).body;
        expect(post.body).toContain('Thứ Hai');
        seen.push(id!);
      }
    }
    expect(new Set(seen).size).toBe(4);
  });

  it('mã mẫu lạ thì không tạo tài khoản', async () => {
    const body = { email: 'la@example.com', password: 'mat-khau-du-dai-1', name: 'Chủ', shopName: 'Tiệm', templateSlug: 'khong-co' };
    await http.post('/v1/auth/register').send(body).expect(404);
    const { templateSlug: _drop, ...plain } = body;
    await http.post('/v1/auth/register').send(plain).expect(201);
  });

  it('người đã đăng nhập tạo shop MỚI từ mẫu; shop cũ giữ nguyên và người khác không chạm được', async () => {
    const mine = await registerShop(http, 'Shop cũ');
    const other = await registerShop(http, 'Shop người khác');
    const before = (await http.get(`/v1/manage/apps/${mine.appId}/draft`).set(mine.h).expect(200)).body;

    await unlimitedShops(mine.userId);
    const made = (await http.post('/v1/manage/shops').set(auth(mine.accessToken)).send({ shopName: 'Quán mới', templateSlug: 'fnb' }).expect(201)).body;
    expect(made).toMatchObject({ name: 'Quán mới', role: 'OWNER' });
    expect(made.id).not.toBe(mine.merchantId);

    const me = (await http.get('/v1/auth/me').set(auth(mine.accessToken)).expect(200)).body;
    expect(me.merchants.map((s: { id: string }) => s.id).sort()).toEqual([mine.merchantId, made.id].sort());
    expect((await http.get(`/v1/manage/apps/${mine.appId}/draft`).set(mine.h).expect(200)).body).toEqual(before);
    expect(await list(mine.h, 'product')).toEqual([]);
    expect(await list({ ...auth(mine.accessToken), 'x-merchant-id': made.id }, 'product')).toHaveLength(4);

    // Chéo tenant: người khác không đọc được shop mới, shop của họ không nhận thêm nội dung.
    await http.get('/v1/manage/content/product').set({ ...auth(other.accessToken), 'x-merchant-id': made.id }).expect(403);
    await http.get(`/v1/manage/apps/${made.appId}/draft`).set(other.h).expect(404);
    expect(await list(other.h, 'product')).toEqual([]);
  });

  it('tạo shop cần đăng nhập, dữ liệu đúng, và không quá số shop mà gói của tài khoản cho', async () => {
    const s = await registerShop(http);
    const post = (body: object) => http.post('/v1/manage/shops').set(auth(s.accessToken)).send(body);
    await http.post('/v1/manage/shops').send({ shopName: 'A', templateSlug: 'spa' }).expect(401);
    await post({ shopName: '  ', templateSlug: 'spa' }).expect(400);
    await post({ shopName: 'A', templateSlug: '../x' }).expect(400);
    await post({ shopName: 'A', templateSlug: 'khong-co' }).expect(404);
    await post({ shopName: 'A', templateSlug: 'spa', merchantId: s.merchantId }).expect(400);

    // Làm nhân viên ở shop khác không tính vào giới hạn.
    const boss = await registerShop(http);
    await addMember(boss.merchantId, s.userId, 'STAFF');
    await limitShops(s.userId, 3);
    const results = await Promise.all(Array.from({ length: 4 }, (_, i) => post({ shopName: `Shop ${i}`, templateSlug: 'spa' })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    const refused = results.filter((r) => r.status !== 201);
    expect(refused.map((r) => r.body.code)).toEqual(['SHOP_LIMIT', 'SHOP_LIMIT']);
  });

  it('gói không ghi số cửa hàng thì không giới hạn', async () => {
    const s = await registerShop(http);
    await unlimitedShops(s.userId);
    const post = (i: number) => http.post('/v1/manage/shops').set(auth(s.accessToken)).send({ shopName: `Shop ${i}`, templateSlug: 'spa' });
    for (let i = 0; i < 11; i++) await post(i).expect(201);
  });
});
