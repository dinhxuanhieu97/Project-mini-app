import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { adminSql, createTestApp, registerShop, resetDb } from './helpers';

describe('Câu lỗi theo ngôn ngữ (x-locale)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({ limits: { publicPerMinute: 3 } });
    http = request(app.getHttpServer());
  });
  beforeEach(resetDb);
  afterAll(async () => {
    await app.close();
  });

  const bad = (h: Record<string, string>) => http.post('/v1/manage/content/service').set(h).send({ title: '', data: { price: 2_000_000_000 } }).expect(400);

  it('không gửi, hoặc gửi tên lạ, hoặc trình duyệt tiếng Anh: vẫn tiếng Việt', async () => {
    const s = await registerShop(http);
    const vi = (await bad(s.h)).body;
    expect(vi.message).toBe('Nội dung không hợp lệ');
    const headers: Record<string, string>[] = [{ 'x-locale': 'fr' }, { 'x-locale': 'vi' }, { 'accept-language': 'en-US,en;q=0.9' }];
    for (const h of headers) expect((await bad({ ...s.h, ...h })).body).toEqual(vi);
  });

  it('dịch câu chung và từng ô, giữ nguyên code và path', async () => {
    const s = await registerShop(http);
    const vi = (await bad(s.h)).body;
    const en = (await bad({ ...s.h, 'x-locale': 'en' })).body;
    expect(en).toEqual({ ...vi, message: 'Some details are not valid', issues: [{ path: ['title'], message: 'Required' }] });
    expect((await bad({ ...s.h, 'x-locale': 'zh-CN' })).body.issues[0].message).toBe('未填写');
  });

  it('dịch lỗi từ guard, đăng nhập và giới hạn tần suất', async () => {
    expect((await http.get('/v1/auth/me').set('x-locale', 'en').expect(401)).body.message).toBe('Please sign in');
    expect((await http.post('/v1/auth/login').set('x-locale', 'en').send({ email: 'a@b.vn', password: 'x' }).expect(401)).body.message).toMatch(/^Wrong email or password/);
    let last;
    for (let i = 0; i < 5; i++) last = await http.get('/v1/public/templates').set('x-locale', 'en');
    expect([last!.status, last!.body.message]).toEqual([429, 'Too many attempts in a short time. Please try again later.']);
    expect(last!.headers['retry-after']).toBeDefined();
  });

  it('dịch lỗi từng dòng khi nhập sản phẩm; tên cột trong file giữ tiếng Việt', async () => {
    const s = await registerShop(http);
    const r = await http.post('/v1/manage/products/import').set({ ...s.h, 'x-locale': 'en' }).send({ csv: 'Tên sản phẩm,Giá bán\nÁo,abc', apply: false }).expect(200);
    expect(r.body.errors).toEqual([expect.objectContaining({ line: 2, column: 'Giá bán', message: 'The price must be an amount in VND, for example 189000 or 189.000.' })]);
  });

  it('dịch lỗi gửi thư đã lưu trong DB, không sửa DB', async () => {
    const s = await registerShop(http);
    const settings = { enabled: false, smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpUser: 'a@b.vn', smtpPassword: 'mat-khau-thu', fromName: '', recipients: ['a@b.vn'], onNewOrder: true, onPaid: true, onBooking: true, password: s.password };
    await http.put('/v1/manage/alerts').set(s.h).send(settings).expect(200);
    await adminSql("UPDATE alert_settings SET last_error = 'Địa chỉ người nhận bị từ chối.'");
    expect((await http.get('/v1/manage/alerts').set({ ...s.h, 'x-locale': 'en' }).expect(200)).body.settings.lastError).toBe('The recipient address was refused.');
    expect((await http.get('/v1/manage/alerts').set(s.h).expect(200)).body.settings.lastError).toBe('Địa chỉ người nhận bị từ chối.');
  });
});
