import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ProductImportResult } from '@saas/schema';
import request from 'supertest';
import { addMember, createTestApp, registerShop, resetDb, type Shop } from './helpers';

describe('Nhập/xuất CSV sản phẩm', () => {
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

  type Item = { id: string; title: string; data: Record<string, any>; parentId: string | null; sortOrder: number; visible: boolean; updatedAt: string; imageId: string | null };
  const list = async (h: Shop['h'], kind = 'product'): Promise<Item[]> => (await http.get(`/v1/manage/content/${kind}`).set(h).expect(200)).body;
  const run = async (h: Shop['h'], csv: string, apply: boolean): Promise<ProductImportResult> => (await http.post('/v1/manage/products/import').set(h).send({ csv, apply }).expect(200)).body;
  const exported = async (h: Shop['h']) => (await http.get('/v1/manage/products/export').set(h).expect(200)).text;

  it('xem trước không ghi gì; nhập thật tạo sản phẩm và danh mục theo "Cha > Con"', async () => {
    const { h } = await registerShop(http);
    const csv = ['Tên sản phẩm;Danh mục;Giá bán;Giá gốc;Đơn vị;Nổi bật;Hiển thị;Mô tả', 'Sữa rửa mặt;Chăm sóc da > Làm sạch;189.000đ;229000;Tuýp 120ml;Có;Có;Dịu nhẹ', 'Dầu gội;Tóc;145000;;Chai 500ml;Không;Không;'].join('\r\n');

    const preview = await run(h, csv, false);
    expect(preview).toMatchObject({ applied: false, created: 2, updated: 0, unchanged: 0, errors: [], categoriesCreated: ['Chăm sóc da', 'Chăm sóc da > Làm sạch', 'Tóc'] });
    expect(await list(h)).toHaveLength(0);
    expect(await list(h, 'category')).toHaveLength(0);

    expect(await run(h, csv, true)).toMatchObject({ applied: true, created: 2 });
    const [milk, shampoo] = await list(h);
    expect(milk).toMatchObject({ title: 'Sữa rửa mặt', visible: true, data: { price: 189000, originalPrice: 229000, unit: 'Tuýp 120ml', featured: true, description: 'Dịu nhẹ', gallery: [] } });
    expect(shampoo).toMatchObject({ title: 'Dầu gội', visible: false, data: { price: 145000, featured: false } });
    expect(shampoo!.data.originalPrice).toBeUndefined();
    const cats = await list(h, 'category');
    expect(cats.map((c) => c.title).sort()).toEqual(['Chăm sóc da', 'Làm sạch', 'Tóc']);
    const root = cats.find((c) => c.title === 'Chăm sóc da')!;
    expect(cats.find((c) => c.title === 'Làm sạch')!.parentId).toBe(root.id);
    expect(milk!.parentId).toBe(cats.find((c) => c.title === 'Làm sạch')!.id);
    expect(shampoo!.parentId).toBe(cats.find((c) => c.title === 'Tóc')!.id);
  });

  it('xuất ra file nhập lại được: nhập lại không đổi gì, không tạo trùng', async () => {
    const { h } = await registerShop(http);
    await run(h, 'Tên;Danh mục;Giá\n=Combo 1;Cha > Con;100000\n-20% quà;;50000', true);
    const before = await list(h);
    const csv = await exported(h);
    expect(csv.startsWith('﻿Tên sản phẩm;Danh mục;Giá bán')).toBe(true);
    expect(csv).toContain("'=Combo 1");
    expect(csv).toContain('Cha > Con');

    expect(await run(h, csv, true)).toMatchObject({ applied: true, created: 0, updated: 0, unchanged: 2, categoriesCreated: [] });
    const after = await list(h);
    expect(after.map((i) => i.id)).toEqual(before.map((i) => i.id));
    expect(after.map((i) => i.updatedAt)).toEqual(before.map((i) => i.updatedAt));
    expect(after.map((i) => i.title)).toEqual(['=Combo 1', '-20% quà']);
  });

  it('trùng tên thì cập nhật; cột không có trong file giữ nguyên, ô trống ở cột có mặt thì xóa; ảnh giữ nguyên', async () => {
    const { h } = await registerShop(http);
    const media = (await http.post('/v1/manage/media').set(h).set('content-type', 'image/png').send(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')).expect(201)).body.id;
    await run(h, 'Tên;Giá;Giá gốc;Đơn vị;Mô tả\nSerum;285000;300000;Chai 30ml;Cấp nước', true);
    const [serum] = await list(h);
    await http.put(`/v1/manage/content/product/${serum!.id}`).set(h).send({ title: serum!.title, data: serum!.data, imageId: media, parentId: null, sortOrder: serum!.sortOrder, visible: true }).expect(200);

    const r = await run(h, 'tên sản phẩm;giá bán;giá gốc\nSERUM;250.000;', true);
    expect(r).toMatchObject({ applied: true, created: 0, updated: 1 });
    const [now] = await list(h);
    expect(now!.id).toBe(serum!.id);
    expect(now!.imageId).toBe(media);
    expect(now!.title).toBe('SERUM'); // file là bản đúng: tên viết hoa theo file
    expect(now!.data).toMatchObject({ price: 250000, unit: 'Chai 30ml', description: 'Cấp nước' });
    expect(now!.data.originalPrice).toBeUndefined();
  });

  it('có lỗi thì không ghi dòng nào và báo đúng dòng, đúng cột', async () => {
    const { h } = await registerShop(http);
    const csv = ['Tên;Giá;Giá gốc;Nổi bật', 'Tốt;1000;;Có', ';2000;;', 'Giá sai;abc;;', 'Gốc thấp;5000;100;', 'Cờ lạ;1;;có lẽ', 'Tốt;3000;;'].join('\n');
    const r = await run(h, csv, true);
    expect(r.applied).toBe(false);
    expect(r.errors).toEqual([
      { line: 3, column: 'Tên sản phẩm', message: 'Thiếu tên sản phẩm.' },
      { line: 4, column: 'Giá bán', message: 'Giá bán phải là số tiền đồng, ví dụ 189000 hoặc 189.000.' },
      { line: 5, column: 'Giá gốc', message: 'Giá gốc không được thấp hơn giá bán' },
      { line: 6, column: 'Nổi bật', message: 'Ghi “Có” hoặc “Không”.' },
      { line: 7, column: 'Tên sản phẩm', message: 'Trùng tên với dòng 2.' },
    ]);
    expect(await list(h)).toHaveLength(0);
  });

  it('lỗi chung của file: thiếu cột, rỗng, cột lạ được báo là bỏ qua', async () => {
    const { h } = await registerShop(http);
    expect((await run(h, 'Tên\nA', false)).errors).toEqual([{ line: null, message: 'Thiếu cột “Giá bán”.' }]);
    expect((await run(h, '', false)).errors).toEqual([{ line: null, message: 'File trống.' }]);
    expect(await run(h, 'Tên;Giá;Màu\nA;1;đỏ', false)).toMatchObject({ errors: [], ignoredColumns: ['Màu'], created: 1 });
    await http.post('/v1/manage/products/import').set(h).send({ csv: 1 }).expect(400);
  });

  it('danh mục trùng tên thì báo, không đoán', async () => {
    const { h } = await registerShop(http);
    for (const title of ['Da', 'Da']) await http.post('/v1/manage/content/category').set(h).send({ title, data: {} }).expect(201);
    const r = await run(h, 'Tên;Giá;Danh mục\nA;1;Da\nB;1;A > B > C', true);
    expect(r.errors).toEqual([
      { line: 2, column: 'Danh mục', message: 'Có 2 danh mục tên “Da”. Ghi rõ “Cha > Con”.' },
      { line: 3, column: 'Danh mục', message: 'Danh mục chỉ có 2 cấp: “Cha > Con”.' },
    ]);
  });

  it('giới hạn 500 sản phẩm tính cả sản phẩm đang có', async () => {
    const { h } = await registerShop(http);
    const rows = (from: number, n: number) => ['Tên;Giá', ...Array.from({ length: n }, (_, i) => `P${from + i};1`)].join('\n');
    expect(await run(h, rows(0, 500), true)).toMatchObject({ applied: true, created: 500 });
    const r = await run(h, rows(500, 1), true);
    expect(r.applied).toBe(false);
    expect(r.errors[0]!.message).toContain('tối đa 500');
    expect(await list(h)).toHaveLength(500);
  });

  it('nhân viên xuất được nhưng không nhập được; người ngoài và khách không dùng được; shop khác không bị đụng', async () => {
    const mine = await registerShop(http, 'Của tôi');
    const theirs = await registerShop(http, 'Của họ');
    await run(mine.h, 'Tên;Giá\nA;1', true);
    await run(theirs.h, 'Tên;Giá\nB;2', true);

    const staff = await registerShop(http, 'Nhân viên');
    await addMember(mine.merchantId, staff.userId, 'STAFF');
    const asStaff = { authorization: `Bearer ${staff.accessToken}`, 'x-merchant-id': mine.merchantId };
    expect(await exported(asStaff)).toContain('A;');
    await http.post('/v1/manage/products/import').set(asStaff).send({ csv: 'Tên;Giá\nC;3', apply: true }).expect(403);

    const intruder = { authorization: theirs.h.authorization!, 'x-merchant-id': mine.merchantId };
    await http.get('/v1/manage/products/export').set(intruder).expect(403);
    await http.post('/v1/manage/products/import').set(intruder).send({ csv: 'Tên;Giá\nC;3', apply: true }).expect(403);
    await http.get('/v1/manage/products/export').expect(401);
    await http.post('/v1/manage/products/import').send({ csv: 'Tên;Giá\nC;3' }).expect(401);

    expect(await exported(theirs.h)).not.toContain('A;');
    expect((await list(mine.h)).map((i) => i.title)).toEqual(['A']);
    expect((await list(theirs.h)).map((i) => i.title)).toEqual(['B']);
  });
});
