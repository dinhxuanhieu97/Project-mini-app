import type { NestExpressApplication } from '@nestjs/platform-express';
import { PublicContent, PublicProduct, type ProductImportResult } from '@saas/schema';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp, registerShop, resetDb, type Shop } from './helpers';

describe('Biến thể sản phẩm', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({ orders: { perIp: 1000, perPhonePerHour: 50 } });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  const M = { id: randomUUID(), name: 'Size M', price: 150000 };
  const L = { id: randomUUID(), name: 'Size L', price: 180000 };
  const create = (s: Shop, data: object, title = 'Áo thun') => http.post('/v1/manage/content/product').set(s.h).send({ title, data });
  async function openShop() {
    const s = await registerShop(http);
    await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
    return s;
  }
  const order = (s: Shop, items: object[], expectedTotal: number) =>
    http
      .post('/v1/public/orders')
      .query({ merchantId: s.merchantId })
      .send({ clientRef: randomUUID(), items, customer: { name: 'Nguyễn An', phone: '0912345678', address: '12 Lê Lợi, Quận 1' }, expectedTotal });

  it('lưu biến thể; giá sản phẩm tự lấy theo biến thể rẻ nhất, bỏ giá nhập tay', async () => {
    const s = await registerShop(http);
    const r = (await create(s, { price: 999, unit: 'Chai 500ml', variants: [L, M] }).expect(201)).body;
    expect(r.data.price).toBe(150000);
    expect(r.data.unit).toBeUndefined(); // biến thể thay cho quy cách
    expect(r.data.variants).toEqual([L, M]);
  });

  it('từ chối: không giá và không biến thể, giá gốc kèm biến thể, trùng tên, trùng mã, quá nhiều, giá lạ', async () => {
    const s = await registerShop(http);
    const bad = async (data: object, field: string) => {
      const r = await create(s, data).expect(400);
      expect(JSON.stringify(r.body)).toContain(field);
    };
    await bad({}, 'price');
    await bad({ originalPrice: 200000, variants: [M] }, 'originalPrice');
    await bad({ variants: [M, { ...L, name: ' size m ' }] }, 'variants');
    await bad({ variants: [M, { ...L, id: M.id }] }, 'variants');
    await bad({ variants: Array.from({ length: 21 }, (_, i) => ({ id: randomUUID(), name: `V${i}`, price: 1 })) }, 'variants');
    await bad({ variants: [{ ...M, price: -1 }] }, 'variants');
    await bad({ variants: [{ ...M, name: '' }] }, 'variants');
  });

  it('Public API: danh sách có biến thể và giá thấp nhất; chi tiết có biến thể; sản phẩm thường có mảng rỗng', async () => {
    const s = await openShop();
    const withV = (await create(s, { variants: [M, L] }).expect(201)).body;
    const plain = (await create(s, { price: 1000 }, 'Khăn').expect(201)).body;
    const content = (await http.get('/v1/public/content').query({ merchantId: s.merchantId }).expect(200)).body;
    expect(PublicContent.safeParse(content).success).toBe(true);
    const a = content.products.find((p: any) => p.id === withV.id);
    expect(a).toMatchObject({ price: 150000, variants: [M, L] });
    expect(content.products.find((p: any) => p.id === plain.id).variants).toEqual([]);
    const detail = (await http.get(`/v1/public/products/${withV.id}`).query({ merchantId: s.merchantId }).expect(200)).body;
    expect(PublicProduct.safeParse(detail).success).toBe(true);
    expect(detail).toMatchObject({ price: 150000, variants: [M, L] });
  });

  it('đặt hàng: giá theo biến thể, chép tên biến thể vào đơn; đổi tên biến thể sau đó không đổi đơn cũ', async () => {
    const s = await openShop();
    const p = (await create(s, { variants: [M, L] }).expect(201)).body;
    const r = (await order(s, [{ productId: p.id, variantId: L.id, quantity: 2 }, { productId: p.id, variantId: M.id, quantity: 1 }], 510000).expect(201)).body;
    expect(r.total).toBe(510000);
    expect(r.items.map((i: any) => [i.variant, i.price, i.quantity])).toEqual([['Size L', 180000, 2], ['Size M', 150000, 1]]);

    await http.put(`/v1/manage/content/product/${p.id}`).set(s.h).send({ title: 'Áo thun', data: { variants: [{ ...L, name: 'Size XL', price: 200000 }] } }).expect(200);
    const l = (await http.get('/v1/manage/orders').set(s.h).expect(200)).body;
    expect(l.items[0].items.map((i: any) => [i.variant, i.price])).toEqual([['Size L', 180000], ['Size M', 150000]]);
  });

  it('đặt hàng bị từ chối: thiếu biến thể, biến thể đã xóa, biến thể lạ, tự gửi biến thể cho sản phẩm thường, giá lệch', async () => {
    const s = await openShop();
    const p = (await create(s, { variants: [M, L] }).expect(201)).body;
    const plain = (await create(s, { price: 1000 }, 'Khăn').expect(201)).body;
    const code = async (items: object[], total: number) => (await order(s, items, total).expect(409)).body.code as string;
    expect(await code([{ productId: p.id, quantity: 1 }], 150000)).toBe('ITEM_UNAVAILABLE');
    expect(await code([{ productId: p.id, variantId: randomUUID(), quantity: 1 }], 150000)).toBe('ITEM_UNAVAILABLE');
    expect(await code([{ productId: plain.id, variantId: M.id, quantity: 1 }], 1000)).toBe('ITEM_UNAVAILABLE');
    expect(await code([{ productId: p.id, variantId: M.id, quantity: 1 }], 1)).toBe('PRICE_CHANGED');
    // Chủ shop xóa Size L: khách còn giỏ cũ chọn L bị chặn.
    await http.put(`/v1/manage/content/product/${p.id}`).set(s.h).send({ title: 'Áo thun', data: { variants: [M] } }).expect(200);
    expect(await code([{ productId: p.id, variantId: L.id, quantity: 1 }], 180000)).toBe('ITEM_UNAVAILABLE');
    // Một dòng cùng sản phẩm cùng biến thể hai lần là sai dữ liệu.
    await order(s, [{ productId: p.id, variantId: M.id, quantity: 1 }, { productId: p.id, variantId: M.id, quantity: 1 }], 300000).expect(400);
  });

  it('chéo cửa hàng: biến thể của shop khác không đặt được qua shop này', async () => {
    const a = await openShop();
    const b = await openShop();
    const pa = (await create(a, { variants: [M] }).expect(201)).body;
    await order(b, [{ productId: pa.id, variantId: M.id, quantity: 1 }], 150000).expect(409);
    expect((await http.get('/v1/manage/orders').set(a.h).expect(200)).body.items).toHaveLength(0);
  });

  it('CSV: xuất ghi giá thấp nhất; nhập lại nguyên file không đổi biến thể; đổi giá sản phẩm có biến thể bị báo lỗi', async () => {
    const s = await registerShop(http);
    const p = (await create(s, { variants: [M, L] }).expect(201)).body;
    const exp = (await http.get('/v1/manage/products/export').set(s.h).expect(200)).text;
    expect(exp).toContain('Áo thun;;150000;');
    const run = async (csv: string, apply: boolean): Promise<ProductImportResult> => (await http.post('/v1/manage/products/import').set(s.h).send({ csv, apply }).expect(200)).body;
    const same = await run(exp, true);
    expect(same.errors).toEqual([]);
    const after = (await http.get('/v1/manage/content/product').set(s.h).expect(200)).body[0];
    expect(after.data.variants).toEqual([M, L]);
    expect(after.id).toBe(p.id);

    const res = await run('Tên sản phẩm;Giá bán\nÁo thun;99000', true);
    expect(res.errors[0]).toMatchObject({ line: 2, column: 'Giá bán' });
    expect(res.errors[0]!.message).toContain('biến thể');
    expect((await http.get('/v1/manage/content/product').set(s.h).expect(200)).body[0].data.price).toBe(150000);
    const unit = await run('Tên sản phẩm;Giá bán;Đơn vị\nÁo thun;150000;Chai 1L', false);
    expect(unit.errors[0]).toMatchObject({ line: 2, column: 'Đơn vị' });
  });
});
