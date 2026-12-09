import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, registerShop, resetDb } from './helpers';

describe('Lỗi kiểm tra dữ liệu bằng tiếng Việt', () => {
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

  const issues = async (h: Record<string, string>, body: object) =>
    (await http.post('/v1/manage/content/service').set(h).send(body).expect(400)).body.issues as { path: (string | number)[]; message: string }[];

  it('thiếu, sai loại, quá giới hạn đều nói bằng tiếng Việt', async () => {
    const s = await registerShop(http);
    expect(await issues(s.h, { title: '', data: {} })).toEqual([expect.objectContaining({ path: ['title'], message: 'Chưa nhập' })]);
    expect(await issues(s.h, { title: 'A', data: {} })).toEqual([expect.objectContaining({ path: ['data', 'price'], message: 'Chưa nhập' })]);
    expect(await issues(s.h, { title: 'A', data: { price: 'abc' } })).toEqual([expect.objectContaining({ message: 'Phải là số' })]);
    expect((await issues(s.h, { title: 'A', data: { price: 2_000_000_000 } }))[0]!.message).toBe('Tối đa 1.000.000.000');
    expect((await issues(s.h, { title: 'x'.repeat(121), data: { price: 1 } }))[0]!.message).toBe('Tối đa 120 ký tự');
  });

  it('thông báo khai riêng trong schema được giữ', async () => {
    const s = await registerShop(http);
    expect((await issues(s.h, { title: 'A', data: { price: 100, originalPrice: 50 } }))[0]!.message).toBe('Giá gốc không được thấp hơn giá bán');
  });
});
