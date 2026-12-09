import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PublicContent, PublicPost, PublicProduct } from '@saas/schema';
import { TEST_PUBLIC_URL, addMember, appRoleClient, createTestApp, registerShop, resetDb, setMerchantStatus, type Shop } from './helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const SERVICE = { title: 'Massage', data: { price: 300000, originalPrice: 400000, durationMin: 60 } };

describe('CMS: nội dung và ảnh', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({ quotaBytes: PNG.length * 3 });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const publish = (s: Shop) => http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
  const upload = (s: Shop, body: Buffer = PNG, type = 'image/png') =>
    http.post('/v1/manage/media').set(s.h).set('content-type', type).send(body);
  const create = (s: Shop, kind: string, body: object) => http.post(`/v1/manage/content/${kind}`).set(s.h).send(body);
  const publicContent = (s: Shop) => http.get('/v1/public/content').query({ merchantId: s.merchantId });
  const pathOf = (url: string) => url.replace(TEST_PUBLIC_URL, '');

  it('tạo, sửa, xóa; Public API chỉ trả mục đang hiển thị, đúng thứ tự và đúng hình dạng', async () => {
    const s = await registerShop(http);
    const img = (await upload(s).expect(201)).body;
    const b = (await create(s, 'service', { ...SERVICE, imageId: img.id, sortOrder: 2 }).expect(201)).body;
    await create(s, 'service', { title: 'Gội đầu', data: { price: 100000 }, sortOrder: 1 }).expect(201);
    await create(s, 'service', { title: 'Ẩn', data: { price: 1 }, visible: false }).expect(201);
    await create(s, 'post', { title: 'Cũ', data: { publishedAt: '2026-01-01' } }).expect(201);
    await create(s, 'post', { title: 'Mới', data: { publishedAt: '2026-11-01', body: 'nội dung dài' } }).expect(201);
    await create(s, 'banner', { title: 'Chào', data: { link: { kind: 'page', page: 'services' } } }).expect(201);
    await create(s, 'promotion', {
      title: 'Gói đôi',
      data: { highlight: '25%', ctaLabel: 'Đặt ngay', link: { kind: 'page', page: 'services' } },
    }).expect(201);

    await publicContent(s).expect(404); // chưa xuất bản
    await publish(s);
    const r = await publicContent(s).expect(200);
    expect(PublicContent.safeParse(r.body).success).toBe(true);
    expect(r.body.services.map((x: any) => x.name)).toEqual(['Gội đầu', 'Massage']);
    expect(r.body.services[1].imageUrl).toBe(img.url);
    expect(r.body.news.map((x: any) => x.title)).toEqual(['Mới', 'Cũ']);
    expect(r.body.news[0].body).toBeUndefined();

    await http.put(`/v1/manage/content/service/${b.id}`).set(s.h).send({ ...SERVICE, title: 'Massage mới' }).expect(200);
    await http.delete(`/v1/manage/content/service/${b.id}`).set(s.h).expect(204);
    await http.delete(`/v1/manage/content/service/${b.id}`).set(s.h).expect(404);
    expect((await publicContent(s)).body.services).toHaveLength(1);
  });

  it('từ chối dữ liệu sai: link ra ngoài, giá gốc thấp hơn giá bán, tự nhập đánh giá, loại lạ', async () => {
    const s = await registerShop(http);
    await create(s, 'banner', { title: 'x', data: { link: { kind: 'url', url: 'https://evil.example' } } }).expect(400);
    await create(s, 'service', { title: 'x', data: { price: 200, originalPrice: 100 } }).expect(400);
    await create(s, 'service', { title: 'x', data: { price: 200, rating: 5 } }).expect(400);
    await create(s, 'post', { title: 'x', data: { publishedAt: '31/12/2026' } }).expect(400);
    await create(s, 'order', SERVICE).expect(404);
  });

  it('ảnh: nhận theo nội dung file, chặn SVG/HTML đội lốt, phục vụ kèm nosniff', async () => {
    const s = await registerShop(http);
    await upload(s, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')).expect(400);
    await http.post('/v1/manage/media').set(s.h).set('content-type', 'image/svg+xml').send('<svg/>').expect(400);
    const img = (await upload(s, PNG, 'image/jpeg').expect(201)).body;
    expect(img.contentType).toBe('image/png'); // theo nội dung, không theo header
    const f = await http.get(pathOf(img.url)).expect(200);
    expect(f.headers['content-type']).toBe('image/png');
    expect(f.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(f.body, PNG)).toBe(0);
  });

  it('ảnh: quá cỡ và quá hạn mức bị từ chối', async () => {
    const s = await registerShop(http);
    await upload(s, Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)])).expect(413);
    for (let i = 0; i < 3; i++) await upload(s).expect(201);
    expect((await upload(s).expect(413)).body.code).toBe('QUOTA_EXCEEDED');
  });

  it('chéo tenant: không đọc/sửa/xóa nội dung shop khác, không dùng được ảnh shop khác', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    const imgA = (await upload(a).expect(201)).body;
    const itemA = (await create(a, 'service', SERVICE).expect(201)).body;

    expect((await http.get('/v1/manage/content/service').set(b.h).expect(200)).body).toEqual([]);
    await http.put(`/v1/manage/content/service/${itemA.id}`).set(b.h).send(SERVICE).expect(404);
    await http.delete(`/v1/manage/content/service/${itemA.id}`).set(b.h).expect(404);
    const bad = await create(b, 'service', { ...SERVICE, imageId: imgA.id }).expect(400);
    expect(bad.body.issues[0].path).toEqual(['imageId']);
    await http.get(`/v1/public/media/${b.merchantId}/${imgA.id}`).expect(404);

    await publish(b);
    expect((await publicContent(b).expect(200)).body.services).toEqual([]);

    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT count(*)::int AS n FROM content_items')).rows[0].n).toBe(0);
      expect((await c.query('SELECT count(*)::int AS n FROM media')).rows[0].n).toBe(0);
    } finally {
      await c.end();
    }
  });

  it('STAFF chỉ xem; thiếu đăng nhập bị chặn', async () => {
    const s = await registerShop(http, 'A');
    const staff = await registerShop(http, 'B');
    await addMember(s.merchantId, staff.userId, 'STAFF');
    const h = { ...staff.h, 'x-merchant-id': s.merchantId };
    await http.get('/v1/manage/content/service').set(h).expect(200);
    await http.post('/v1/manage/content/service').set(h).send(SERVICE).expect(403);
    await http.post('/v1/manage/media').set(h).set('content-type', 'image/png').send(PNG).expect(403);
    await http.get('/v1/manage/content/service').expect(401);
  });

  it('shop tạm ngưng: Mini App không đọc được nội dung và ảnh', async () => {
    const s = await registerShop(http);
    const img = (await upload(s).expect(201)).body;
    await publish(s);
    await setMerchantStatus(s.merchantId, 'suspended');
    await publicContent(s).expect(404);
    await http.get(pathOf(img.url)).expect(404);
  });

  describe('bài viết', () => {
    const detail = (s: Shop, id: string) => http.get(`/v1/public/posts/${id}`).query({ merchantId: s.merchantId });
    const POST = { title: 'Khai trương', data: { tag: 'Sự kiện', body: 'Dòng 1\nDòng 2', publishedAt: '2026-11-01' } };

    it('trả nội dung bài đang hiển thị; bài ẩn, shop chưa xuất bản hay sai loại thì 404', async () => {
      const s = await registerShop(http);
      const shown = (await create(s, 'post', POST).expect(201)).body;
      const hidden = (await create(s, 'post', { ...POST, visible: false }).expect(201)).body;
      const service = (await create(s, 'service', SERVICE).expect(201)).body;
      await detail(s, shown.id).expect(404);
      await publish(s);

      const r = await detail(s, shown.id).expect(200);
      expect(PublicPost.safeParse(r.body).success).toBe(true);
      expect(r.body).toMatchObject({ title: 'Khai trương', tag: 'Sự kiện', body: 'Dòng 1\nDòng 2', publishedAt: '2026-11-01' });
      await detail(s, hidden.id).expect(404);
      await detail(s, service.id).expect(404);
      await detail(s, 'khong-phai-uuid').expect(400);
      await setMerchantStatus(s.merchantId, 'suspended');
      await detail(s, shown.id).expect(404);
    });

    it('chéo tenant: không đọc được bài của shop khác', async () => {
      const a = await registerShop(http, 'Shop A');
      const b = await registerShop(http, 'Shop B');
      const post = (await create(a, 'post', POST).expect(201)).body;
      await publish(a);
      await publish(b);
      await detail(b, post.id).expect(404);
      await detail(a, post.id).expect(200);
    });
  });

  describe('danh mục và sản phẩm', () => {
    const category = async (s: Shop, title: string, extra: object = {}) => (await create(s, 'category', { title, data: {}, ...extra }).expect(201)).body;
    const product = async (s: Shop, title: string, extra: object = {}, data: object = {}) =>
      (await create(s, 'product', { title, data: { price: 100000, ...data }, ...extra }).expect(201)).body;
    const detail = (s: Shop, id: string) => http.get(`/v1/public/products/${id}`).query({ merchantId: s.merchantId });

    it('danh sách công khai không kèm mô tả; chi tiết có mô tả và ảnh chính đứng đầu', async () => {
      const s = await registerShop(http);
      const a = (await upload(s).expect(201)).body;
      const b = (await upload(s).expect(201)).body;
      const root = await category(s, 'Chăm sóc da');
      const child = await category(s, 'Serum', { parentId: root.id });
      const p = await product(s, 'Serum C', { parentId: child.id, imageId: a.id }, { description: 'Mô tả dài', gallery: [b.id], featured: true });
      await publish(s);

      const list = (await publicContent(s).expect(200)).body;
      expect(PublicContent.safeParse(list).success).toBe(true);
      expect(list.categories.map((x: any) => [x.name, x.parentId])).toEqual([['Chăm sóc da', undefined], ['Serum', root.id]]);
      expect(list.products[0]).toMatchObject({ name: 'Serum C', categoryId: child.id, featured: true });
      expect(list.products[0].description).toBeUndefined();
      expect(list.products[0].gallery).toBeUndefined();

      const d = (await detail(s, p.id).expect(200)).body;
      expect(PublicProduct.safeParse(d).success).toBe(true);
      expect(d.description).toBe('Mô tả dài');
      expect(d.images).toEqual([a.url, b.url]);
    });

    it('ẩn danh mục gốc thì ẩn cả danh mục con và sản phẩm bên trong', async () => {
      const s = await registerShop(http);
      const root = await category(s, 'Gốc');
      const child = await category(s, 'Con', { parentId: root.id });
      const p = await product(s, 'Trong con', { parentId: child.id });
      await product(s, 'Không phân loại');
      await publish(s);
      await detail(s, p.id).expect(200);

      await http.put(`/v1/manage/content/category/${root.id}`).set(s.h).send({ title: 'Gốc', data: {}, visible: false }).expect(200);
      const list = (await publicContent(s)).body;
      expect(list.categories).toEqual([]);
      expect(list.products.map((x: any) => x.name)).toEqual(['Không phân loại']);
      await detail(s, p.id).expect(404);
    });

    it('cây danh mục chỉ 2 cấp, không vòng lặp; cha phải là danh mục; còn con thì không xóa được', async () => {
      const s = await registerShop(http);
      const root = await category(s, 'Gốc');
      const child = await category(s, 'Con', { parentId: root.id });
      const other = await category(s, 'Gốc khác');
      const p = await product(s, 'SP', { parentId: root.id });

      await create(s, 'category', { title: 'Cháu', data: {}, parentId: child.id }).expect(400);
      await http.put(`/v1/manage/content/category/${root.id}`).set(s.h).send({ title: 'Gốc', data: {}, parentId: root.id }).expect(400);
      await http.put(`/v1/manage/content/category/${root.id}`).set(s.h).send({ title: 'Gốc', data: {}, parentId: other.id }).expect(400);
      await create(s, 'product', { title: 'x', data: { price: 1 }, parentId: p.id }).expect(400);
      await create(s, 'banner', { title: 'x', data: {}, parentId: root.id }).expect(400);
      await create(s, 'product', { title: 'x', data: { price: 1, soldCount: 99 } }).expect(400);

      expect((await http.delete(`/v1/manage/content/category/${root.id}`).set(s.h).expect(409)).body.code).toBe('CATEGORY_IN_USE');
      await http.delete(`/v1/manage/content/category/${other.id}`).set(s.h).expect(204);
    });

    it('chéo tenant: không dùng được danh mục, ảnh phụ hay đọc sản phẩm của shop khác', async () => {
      const a = await registerShop(http, 'Shop A');
      const b = await registerShop(http, 'Shop B');
      const catA = await category(a, 'A');
      const imgA = (await upload(a).expect(201)).body;
      const pA = await product(a, 'SP A');
      await publish(a);
      await publish(b);

      const parent = await create(b, 'product', { title: 'x', data: { price: 1 }, parentId: catA.id }).expect(400);
      expect(parent.body.issues[0].path).toEqual(['parentId']);
      await create(b, 'category', { title: 'x', data: {}, parentId: catA.id }).expect(400);
      const gallery = await create(b, 'product', { title: 'x', data: { price: 1, gallery: [imgA.id] } }).expect(400);
      expect(gallery.body.issues[0].path).toEqual(['data', 'gallery']);
      await detail(b, pA.id).expect(404);
      await detail(a, pA.id).expect(200);
    });
  });
});
