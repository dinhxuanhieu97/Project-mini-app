import type { NestExpressApplication } from '@nestjs/platform-express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { demoImage } from '../scripts/demo-image';
import { addMember, createTestApp, registerShop, resetDb, TEST_PUBLIC_URL, unlimitedShops } from './helpers';

describe('Cập nhật ảnh mẫu', () => {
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

  type Headers = Record<string, string>;
  type Item = { id: string; updatedAt: string; title: string; data: object; imageId: string; imageUrl: string; parentId: string | null; sortOrder: number; visible: boolean };

  const list = async (h: Headers, kind: string): Promise<Item[]> => (await http.get(`/v1/manage/content/${kind}`).set(h).expect(200)).body;
  const status = async (h: Headers) => (await http.get('/v1/manage/sample-images').set(h).expect(200)).body;
  const refresh = async (h: Headers) => (await http.post('/v1/manage/sample-images').set(h).expect(200)).body;
  const bytesOf = async (url: string) => (await http.get(url.replace(TEST_PUBLIC_URL, '')).expect(200)).body as Buffer;
  const upload = async (h: Headers, data: Buffer): Promise<string> => (await http.post('/v1/manage/media').set(h).set('content-type', 'image/png').send(data).expect(201)).body.id;
  const setImage = (h: Headers, kind: string, item: Item, imageId: string) =>
    http.put(`/v1/manage/content/${kind}/${item.id}`).set(h).send({ title: item.title, data: item.data, imageId, parentId: item.parentId, sortOrder: item.sortOrder, visible: item.visible }).expect(200);

  /** Cửa hàng mẫu Thời trang như hồi còn ảnh vẽ: banner và một sản phẩm dùng ảnh cũ, một sản phẩm dùng ảnh tự tải. */
  async function oldShop() {
    const s = await registerShop(http, 'Shop cũ');
    await unlimitedShops(s.userId);
    const made = (await http.post('/v1/manage/shops').set({ authorization: `Bearer ${s.accessToken}` }).send({ shopName: 'Tiệm', templateSlug: 'thoi-trang' }).expect(201)).body;
    const h = { authorization: `Bearer ${s.accessToken}`, 'x-merchant-id': made.id as string };
    const [banner] = await list(h, 'banner');
    const [first, second] = await list(h, 'product');
    const old = (n: number) => demoImage('#2f4858', '#cfdde4', 100 + n + 1);
    await setImage(h, 'banner', banner!, await upload(h, old(0)));
    await setImage(h, 'product', first!, await upload(h, old(5)));
    const own = demoImage('#000000', '#ffffff', 7);
    await setImage(h, 'product', second!, await upload(h, own));
    return { h, own, userId: s.userId };
  }

  it('shop mới tạo từ mẫu không có gì để cập nhật', async () => {
    const s = await registerShop(http);
    await unlimitedShops(s.userId);
    const made = (await http.post('/v1/manage/shops').set({ authorization: `Bearer ${s.accessToken}` }).send({ shopName: 'Mới', templateSlug: 'spa' }).expect(201)).body;
    expect(await status({ authorization: `Bearer ${s.accessToken}`, 'x-merchant-id': made.id })).toEqual({ outdated: 0 });
    expect(await status(s.h)).toEqual({ outdated: 0 });
  });

  it('chỉ thay ảnh mẫu cũ còn nguyên; ảnh tự tải, tên và giá giữ nguyên; bấm lại không đổi gì', async () => {
    const { h, own } = await oldShop();
    const before = await list(h, 'product');
    expect(await status(h)).toEqual({ outdated: 2 });
    expect(await refresh(h)).toEqual({ updated: 2 });

    const after = await list(h, 'product');
    expect(after.map((i) => [i.title, i.data])).toEqual(before.map((i) => [i.title, i.data]));
    expect(before[0]!.updatedAt).toBeTruthy();
    expect(after.map((i) => i.updatedAt)).toEqual(before.map((i) => i.updatedAt));
    const template = (n: number) => bytesOf(`/v1/public/templates/thoi-trang/images/${n}`);
    expect(await bytesOf(after[0]!.imageUrl)).toEqual(await template(5));
    expect(await bytesOf((await list(h, 'banner'))[0]!.imageUrl)).toEqual(await template(0));
    expect(await bytesOf(after[1]!.imageUrl)).toEqual(own);
    expect(after.slice(1).map((i) => i.imageId)).toEqual(before.slice(1).map((i) => i.imageId));

    expect(await status(h)).toEqual({ outdated: 0 });
    expect(await refresh(h)).toEqual({ updated: 0 });

    // Ảnh cũ không còn ai dùng thì bị xóa khỏi kho; ảnh chủ shop tự tải vẫn còn.
    await http.get(before[0]!.imageUrl.replace(TEST_PUBLIC_URL, '')).expect(404);
    await http.get(before[1]!.imageUrl.replace(TEST_PUBLIC_URL, '')).expect(200);
  });

  it('ảnh cũ còn được dùng ở thư viện ảnh của một sản phẩm thì được giữ lại', async () => {
    const { h } = await oldShop();
    const [first, second] = await list(h, 'product');
    const oldId = first!.imageId;
    await http.put(`/v1/manage/content/product/${second!.id}`).set(h).send({ title: second!.title, data: { ...second!.data, gallery: [oldId] }, imageId: second!.imageId, parentId: second!.parentId, sortOrder: second!.sortOrder, visible: second!.visible }).expect(200);

    expect(await refresh(h)).toEqual({ updated: 2 });
    expect((await list(h, 'product'))[0]!.imageId).not.toBe(oldId);
    await http.get(first!.imageUrl.replace(TEST_PUBLIC_URL, '')).expect(200);
  });

  it('ảnh chụp có người của mẫu Spa (đã đổi) cũng được nhận ra và thay bằng ảnh mới', async () => {
    const s = await registerShop(http);
    await unlimitedShops(s.userId);
    const made = (await http.post('/v1/manage/shops').set({ authorization: `Bearer ${s.accessToken}` }).send({ shopName: 'Spa cũ', templateSlug: 'spa' }).expect(201)).body;
    const h = { authorization: `Bearer ${s.accessToken}`, 'x-merchant-id': made.id as string };
    const care = (await list(h, 'service')).find((i) => i.title === 'Chăm sóc da chuyên sâu')!;
    const oldPhoto = readFileSync(join(__dirname, 'fixtures/spa-2-replaced.jpg'));
    const media = (await http.post('/v1/manage/media').set(h).set('content-type', 'image/jpeg').send(oldPhoto).expect(201)).body.id as string;
    await setImage(h, 'service', care, media);
    expect(await status(h)).toEqual({ outdated: 1 });
    expect(await refresh(h)).toEqual({ updated: 1 });
    const now = (await list(h, 'service')).find((i) => i.id === care.id)!;
    expect(await bytesOf(now.imageUrl)).toEqual(await bytesOf('/v1/public/templates/spa/images/2'));
    expect(await bytesOf(now.imageUrl)).not.toEqual(oldPhoto);
    expect(await status(h)).toEqual({ outdated: 0 });
  });

  it('nhân viên chỉ xem được; người ngoài không đọc, không sửa; mỗi shop chỉ đổi ảnh của mình', async () => {
    const mine = await oldShop();
    const theirs = await oldShopOf('khac@example.com');
    const staff = await registerShop(http, 'Nhân viên');
    await addMember(mine.h['x-merchant-id'], staff.userId, 'STAFF');
    const asStaff = { authorization: `Bearer ${staff.accessToken}`, 'x-merchant-id': mine.h['x-merchant-id'] };
    expect(await status(asStaff)).toEqual({ outdated: 2 });
    await http.post('/v1/manage/sample-images').set(asStaff).expect(403);

    const intruder = { authorization: theirs.authorization, 'x-merchant-id': mine.h['x-merchant-id'] };
    await http.get('/v1/manage/sample-images').set(intruder).expect(403);
    await http.post('/v1/manage/sample-images').set(intruder).expect(403);
    await http.post('/v1/manage/sample-images').expect(401);

    expect(await refresh(mine.h)).toEqual({ updated: 2 });
    expect(await status(theirs)).toEqual({ outdated: 1 });
  });

  /** Shop của một tài khoản khác, có một banner dùng ảnh mẫu cũ. */
  async function oldShopOf(email: string) {
    const r = await http.post('/v1/auth/register').send({ email, password: 'mat-khau-du-dai-1', name: 'Khác', shopName: 'Quán', templateSlug: 'fnb' }).expect(201);
    const h = { authorization: `Bearer ${r.body.accessToken}`, 'x-merchant-id': r.body.merchants[0].id as string };
    const [banner] = await list(h, 'banner');
    await setImage(h, 'banner', banner!, await upload(h, demoImage('#b4451f', '#ffd9c4', 201)));
    return h;
  }
});

describe('Cập nhật ảnh mẫu khi hết dung lượng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const old = demoImage('#8a3b5c', '#f3d5e0', 1);

  beforeAll(async () => {
    app = await createTestApp({ quotaBytes: old.length + 1000 });
    http = request(app.getHttpServer());
    await resetDb();
  });
  afterAll(async () => {
    await app.close();
  });

  it('báo lỗi và giữ nguyên ảnh cũ', async () => {
    const s = await registerShop(http);
    const media = (await http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(old).expect(201)).body;
    await http.post('/v1/manage/content/banner').set(s.h).send({ title: 'Banner', data: {}, imageId: media.id }).expect(201);
    const r = await http.post('/v1/manage/sample-images').set(s.h).expect(413);
    expect(r.body.code).toBe('QUOTA_EXCEEDED');
    expect((await http.get('/v1/manage/content/banner').set(s.h).expect(200)).body[0].imageId).toBe(media.id);
  });
});

describe('Cập nhật ảnh mẫu khi dung lượng vừa đủ sau khi xóa ảnh cũ', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const old = demoImage('#2f4858', '#cfdde4', 101);
  const photo = readFileSync(join(__dirname, '../src/templates/images/thoi-trang/0.jpg'));

  beforeAll(async () => {
    // Chưa xóa ảnh cũ thì ảnh mới không lọt; xóa rồi thì vừa.
    app = await createTestApp({ quotaBytes: old.length + photo.length - 100 });
    http = request(app.getHttpServer());
    await resetDb();
  });
  afterAll(async () => {
    await app.close();
  });

  it('đổi được và giải phóng dung lượng ảnh cũ', async () => {
    const s = await registerShop(http);
    const media = (await http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(old).expect(201)).body;
    await http.post('/v1/manage/content/banner').set(s.h).send({ title: 'Banner', data: {}, imageId: media.id }).expect(201);
    expect((await http.post('/v1/manage/sample-images').set(s.h).expect(200)).body).toEqual({ updated: 1 });
    const banner = (await http.get('/v1/manage/content/banner').set(s.h).expect(200)).body[0];
    expect(banner.imageId).not.toBe(media.id);
    await http.get(banner.imageUrl.replace(TEST_PUBLIC_URL, '')).expect(200);
    await http.get(media.url.replace(TEST_PUBLIC_URL, '')).expect(404);
  });
});
