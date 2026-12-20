import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PublicContent } from '@saas/schema';
import { addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop, publishDraft } from './helpers';

const PROFILE = { intro: 'Spa chăm sóc da.\nMở từ 2020.', phone: '1900 1234', hours: '9:00–20:00 hằng ngày', zaloOaId: '1234567890123456789' };
const BRANCH = { title: 'Chi nhánh Quận 1', data: { address: '12 Lê Lợi, Quận 1', phone: '0901 234 567' } };

describe('Thông tin cửa hàng và chi nhánh', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const publish = (s: Shop) => publishDraft(http, s.appId, s.h);
  const save = (s: Shop, body: object) => http.put('/v1/manage/profile').set(s.h).send(body);
  const branch = (s: Shop, body: object) => http.post('/v1/manage/content/branch').set(s.h).send(body);
  const publicContent = (s: Shop) => http.get('/v1/public/content').query({ merchantId: s.merchantId });

  it('lưu, đọc lại; Public API trả thông tin và chi nhánh đang hiển thị', async () => {
    const s = await registerShop(http);
    expect((await http.get('/v1/manage/profile').set(s.h).expect(200)).body).toEqual({});
    await save(s, PROFILE).expect(200);
    await branch(s, { ...BRANCH, sortOrder: 2 }).expect(201);
    await branch(s, { title: 'Chi nhánh chính', data: { address: '1 Trần Phú' }, sortOrder: 1 }).expect(201);
    await branch(s, { ...BRANCH, title: 'Đã đóng', visible: false }).expect(201);
    await publicContent(s).expect(404);
    await publish(s);

    const r = await publicContent(s).expect(200);
    expect(PublicContent.safeParse(r.body).success).toBe(true);
    expect(r.body.profile).toEqual(PROFILE);
    expect(r.body.branches.map((b: any) => b.name)).toEqual(['Chi nhánh chính', 'Chi nhánh Quận 1']);
    expect(r.body.branches[1]).toMatchObject(BRANCH.data);

    await save(s, {}).expect(200);
    expect((await publicContent(s)).body.profile).toEqual({});
  });

  it('đổi tên cửa hàng: chỉ shop đó đổi, không lọt vào hồ sơ công khai, bỏ trống bị từ chối', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    const names = async (s: Shop) => (await http.get('/v1/auth/me').set(s.h).expect(200)).body.merchants.map((m: any) => m.name);

    expect((await save(a, { ...PROFILE, shopName: '  Tiệm Mới  ' }).expect(200)).body).toEqual(PROFILE);
    expect(await names(a)).toEqual(['Tiệm Mới']);
    expect(await names(b)).toEqual(['Shop B']);
    await publish(a);
    expect((await publicContent(a).expect(200)).body.profile).toEqual(PROFILE);

    await save(a, PROFILE).expect(200);
    expect(await names(a)).toEqual(['Tiệm Mới']);
    expect((await save(a, { shopName: '   ' }).expect(400)).body.issues[0].path).toEqual(['shopName']);
    await save(a, { shopName: 'a'.repeat(121) }).expect(400);
  });

  it('từ chối dữ liệu sai: thiếu địa chỉ, số điện thoại lạ, trường ngoài danh sách', async () => {
    const s = await registerShop(http);
    await branch(s, { title: 'x', data: {} }).expect(400);
    await branch(s, { title: 'x', data: { address: 'a', mapUrl: 'https://evil.example' } }).expect(400);
    const bad = await save(s, { phone: 'javascript:alert(1)' }).expect(400);
    expect(bad.body.issues[0].path).toEqual(['phone']);
    await save(s, { website: 'https://evil.example' }).expect(400);
    await save(s, { intro: 'a'.repeat(2001) }).expect(400);
    expect((await save(s, { zaloOaId: 'https://zalo.me/abc' }).expect(400)).body.issues[0].path).toEqual(['zaloOaId']);
  });

  const upload = (s: Shop) =>
    http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')).expect(201);

  it('logo: Public API chỉ trả địa chỉ ảnh; không nhận ảnh của shop khác', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    const logo = (await upload(a)).body;
    await publish(a);

    const bad = await save(b, { logoId: logo.id }).expect(400);
    expect(bad.body.issues[0].path).toEqual(['logoId']);
    await save(a, { logoUrl: 'https://evil.example/x.png' }).expect(400);
    expect((await save(a, { logoId: logo.id }).expect(200)).body).toEqual({ logoId: logo.id, logoUrl: logo.url });

    const r = await publicContent(a).expect(200);
    expect(PublicContent.safeParse(r.body).success).toBe(true);
    expect(r.body.profile).toEqual({ logoUrl: logo.url });

    await save(a, {}).expect(200);
    expect((await publicContent(a)).body.profile).toEqual({});
  });

  it('STAFF chỉ xem; thiếu đăng nhập bị chặn', async () => {
    const s = await registerShop(http, 'A');
    const staff = await registerShop(http, 'B');
    await addMember(s.merchantId, staff.userId, 'STAFF');
    const h = { ...staff.h, 'x-merchant-id': s.merchantId };
    await http.get('/v1/manage/profile').set(h).expect(200);
    await http.put('/v1/manage/profile').set(h).send(PROFILE).expect(403);
    await http.post('/v1/manage/content/branch').set(h).send(BRANCH).expect(403);
    await http.get('/v1/manage/profile').expect(401);
  });

  it('chéo tenant: không đọc hay ghi thông tin, chi nhánh của shop khác', async () => {
    const a = await registerShop(http, 'Shop A');
    const b = await registerShop(http, 'Shop B');
    await save(a, PROFILE).expect(200);
    const item = (await branch(a, BRANCH).expect(201)).body;
    await publish(a);
    await publish(b);

    expect((await http.get('/v1/manage/profile').set(b.h).expect(200)).body).toEqual({});
    await http.get('/v1/manage/profile').set({ ...b.h, 'x-merchant-id': a.merchantId }).expect(403);
    await http.put(`/v1/manage/content/branch/${item.id}`).set(b.h).send(BRANCH).expect(404);
    const r = await publicContent(b).expect(200);
    expect(r.body.profile).toEqual({});
    expect(r.body.branches).toEqual([]);

    const c = await appRoleClient();
    try {
      expect((await c.query('SELECT count(*)::int AS n FROM shop_profiles')).rows[0].n).toBe(0);
    } finally {
      await c.end();
    }
  });
});
