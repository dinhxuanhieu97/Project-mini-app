import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { addMember, createTestApp, registerShop, resetDb, type Shop } from './helpers';

/** S94: liệt kê, xóa và dọn ảnh không được làm mất ảnh đang dùng, và không đụng ảnh của shop khác. */
describe('Quản lý ảnh đã tải lên', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const upload = async (s: Shop): Promise<{ id: string; url: string }> =>
    (await http.post('/v1/manage/media').set(s.h).set('content-type', 'image/png').send(PNG).expect(201)).body;
  const list = async (s: Shop): Promise<string[]> => (await http.get('/v1/manage/media').set(s.h).expect(200)).body.items.map((m: { id: string }) => m.id);
  const remove = (s: Shop, id: string) => http.delete(`/v1/manage/media/${id}`).set(s.h);
  const cleanup = (s: Shop, dryRun?: boolean) => http.post('/v1/manage/media/cleanup').query(dryRun === undefined ? {} : { dryRun: String(dryRun) }).set(s.h);
  const publicFile = (s: Shop, id: string) => http.get(`/v1/public/media/${s.merchantId}/${id}`);
  const product = (s: Shop, body: object) => http.post('/v1/manage/content/product').set(s.h).send(body).expect(201);

  /** Đặt ảnh làm logo khối Đầu trang trong bản nháp. */
  async function useInDraft(s: Shop, url: string) {
    const d = (await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(200)).body;
    d.config.pages.home.blocks.unshift({ id: 'hdr-logo', type: 'header', variant: 'h1', hidden: false, props: { title: 'Luna', logoUrl: url } });
    await http.put(`/v1/manage/apps/${s.appId}/draft`).set(s.h).send({ revision: d.revision, config: d.config }).expect(200);
  }
  /** Gỡ ảnh khỏi bản nháp (bản đã phát hành vẫn giữ). */
  async function dropFromDraft(s: Shop) {
    const d = (await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(200)).body;
    d.config.pages.home.blocks = d.config.pages.home.blocks.filter((b: { id: string }) => b.id !== 'hdr-logo');
    await http.put(`/v1/manage/apps/${s.appId}/draft`).set(s.h).send({ revision: d.revision, config: d.config }).expect(200);
  }

  describe('liệt kê', () => {
    it('chỉ thấy ảnh của shop mình, mới nhất trước', async () => {
      const a = await registerShop(http, 'A');
      const b = await registerShop(http, 'B');
      const a1 = await upload(a);
      const a2 = await upload(a);
      const b1 = await upload(b);
      expect(await list(a)).toEqual([a2.id, a1.id]);
      expect(await list(b)).toEqual([b1.id]);
    });
  });

  describe('xóa một ảnh', () => {
    it('ảnh không còn dùng: 204, mất khỏi danh sách và không tải được nữa', async () => {
      const s = await registerShop(http);
      const m = await upload(s);
      await publicFile(s, m.id).expect(200);
      await remove(s, m.id).expect(204);
      expect(await list(s)).toEqual([]);
      await publicFile(s, m.id).expect(404);
    });

    it('ảnh của shop khác: 404 và ảnh đó còn nguyên', async () => {
      const a = await registerShop(http, 'A');
      const b = await registerShop(http, 'B');
      const m = await upload(b);
      const r = await remove(a, m.id).expect(404);
      expect(r.body.code).toBe('NOT_FOUND');
      expect(await list(b)).toEqual([m.id]);
      await publicFile(b, m.id).expect(200);
    });

    it('mã ảnh sai định dạng: 400', async () => {
      const s = await registerShop(http);
      await remove(s, 'khong-phai-uuid').expect(400);
    });

    it('STAFF không được xóa', async () => {
      const owner = await registerShop(http, 'A');
      const staff = await registerShop(http, 'B');
      await addMember(owner.merchantId, staff.userId, 'STAFF');
      const m = await upload(owner);
      await http.delete(`/v1/manage/media/${m.id}`).set({ authorization: `Bearer ${staff.accessToken}`, 'x-merchant-id': owner.merchantId }).expect(403);
      expect(await list(owner)).toEqual([m.id]);
    });

    describe('ảnh đang được dùng thì trả 409 MEDIA_IN_USE và giữ ảnh', () => {
      const expectInUse = async (s: Shop, id: string) => {
        const r = await remove(s, id).expect(409);
        expect(r.body).toEqual({ code: 'MEDIA_IN_USE', message: expect.any(String) });
        expect(await list(s)).toContain(id);
        await publicFile(s, id).expect(200);
      };

      it('ảnh chính của sản phẩm', async () => {
        const s = await registerShop(http);
        const m = await upload(s);
        await product(s, { title: 'Serum', imageId: m.id, data: { price: 100000 } });
        await expectInUse(s, m.id);
      });

      it('ảnh trong thư viện ảnh sản phẩm', async () => {
        const s = await registerShop(http);
        const m = await upload(s);
        await product(s, { title: 'Serum', data: { price: 100000, gallery: [m.id] } });
        await expectInUse(s, m.id);
      });

      it('logo cửa hàng', async () => {
        const s = await registerShop(http);
        const m = await upload(s);
        await http.put('/v1/manage/profile').set(s.h).send({ logoId: m.id }).expect(200);
        await expectInUse(s, m.id);
      });

      it('bản nháp giao diện', async () => {
        const s = await registerShop(http);
        const m = await upload(s);
        await useInDraft(s, m.url);
        await expectInUse(s, m.id);
      });

      it('bản đã phát hành, kể cả khi bản nháp đã bỏ ảnh', async () => {
        const s = await registerShop(http);
        const m = await upload(s);
        await useInDraft(s, m.url);
        await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
        await dropFromDraft(s);
        await expectInUse(s, m.id);
      });
    });
  });

  describe('dọn ảnh không còn dùng', () => {
    /** Một ảnh rảnh và một ảnh ở mỗi nơi đang dùng. */
    async function seed(s: Shop) {
      const free = await upload(s);
      const main = await upload(s);
      const gallery = await upload(s);
      const logo = await upload(s);
      const released = await upload(s);
      await product(s, { title: 'Serum', imageId: main.id, data: { price: 100000, gallery: [gallery.id] } });
      await http.put('/v1/manage/profile').set(s.h).send({ logoId: logo.id }).expect(200);
      await useInDraft(s, released.url);
      await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
      await dropFromDraft(s);
      return { free, used: [main, gallery, logo, released].map((m) => m.id) };
    }

    it('mặc định chỉ liệt kê, không xóa gì', async () => {
      const s = await registerShop(http);
      const { free, used } = await seed(s);
      const r = await cleanup(s).expect(201);
      expect(r.body).toEqual({ orphans: [free.id], deleted: 0 });
      expect((await list(s)).sort()).toEqual([free.id, ...used].sort());
    });

    it('dryRun=false: chỉ xóa ảnh rảnh, ảnh đang dùng ở mọi nơi còn nguyên', async () => {
      const s = await registerShop(http);
      const { free, used } = await seed(s);
      const r = await cleanup(s, false).expect(201);
      expect(r.body).toEqual({ orphans: [free.id], deleted: 1 });
      expect((await list(s)).sort()).toEqual([...used].sort());
      await publicFile(s, free.id).expect(404);
      for (const id of used) await publicFile(s, id).expect(200);
    });

    it('không đụng ảnh của shop khác', async () => {
      const a = await registerShop(http, 'A');
      const b = await registerShop(http, 'B');
      const bFree = await upload(b);
      await upload(a);
      await cleanup(a, false).expect(201);
      expect(await list(b)).toEqual([bFree.id]);
      await publicFile(b, bFree.id).expect(200);
    });

    it('shop chưa có ảnh: trả rỗng', async () => {
      const s = await registerShop(http);
      expect((await cleanup(s, false).expect(201)).body).toEqual({ orphans: [], deleted: 0 });
    });

    it('STAFF không được dọn', async () => {
      const owner = await registerShop(http, 'A');
      const staff = await registerShop(http, 'B');
      await addMember(owner.merchantId, staff.userId, 'STAFF');
      await http.post('/v1/manage/media/cleanup').query({ dryRun: 'false' }).set({ authorization: `Bearer ${staff.accessToken}`, 'x-merchant-id': owner.merchantId }).expect(403);
    });
  });
});
