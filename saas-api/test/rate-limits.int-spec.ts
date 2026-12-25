import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { parseTrustProxy } from '../src/common/rate-limits';
import { TestClock, createTestApp, registerShop, resetDb } from './helpers';

/** T1: giới hạn theo IP cho các đường vào không cần đăng nhập (S11, S68) và IP khách sau proxy. */
describe('Giới hạn theo IP', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const PW = 'mat-khau-du-dai-1';
  const from = (ip: string) => ({ 'x-forwarded-for': ip });

  beforeAll(async () => {
    app = await createTestApp({
      clock,
      limits: { loginPerIp: 8, loginFailsPerIpEmail: 3, registerPerIp: 2, publicPerMinute: 5, templateImagesPerMinute: 8 },
    });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    clock.advance(3600_000); // mỗi test bắt đầu với bộ đếm trống
  });

  it('sai nhiều lần ở một IP chỉ chặn cặp IP + email đó; chủ tài khoản ở IP khác vẫn vào được (S11)', async () => {
    await registerShop(http, 'Luna', 'l@example.com');
    for (let i = 0; i < 3; i++) {
      await http.post('/v1/auth/login').set(from('198.51.100.7')).send({ email: 'l@example.com', password: 'sai-mat-khau-1' }).expect(401);
    }
    const blocked = await http.post('/v1/auth/login').set(from('198.51.100.7')).send({ email: 'l@example.com', password: PW }).expect(429);
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');
    await http.post('/v1/auth/login').set(from('203.0.113.9')).send({ email: 'l@example.com', password: PW }).expect(200);
    // Hết 15 phút thì IP kia thử lại được.
    clock.advance(16 * 60_000);
    await http.post('/v1/auth/login').set(from('198.51.100.7')).send({ email: 'l@example.com', password: PW }).expect(200);
  });

  it('email không có tài khoản cũng bị đếm, nên giới hạn không lộ email nào đã đăng ký', async () => {
    for (let i = 0; i < 3; i++) {
      await http.post('/v1/auth/login').set(from('198.51.100.8')).send({ email: 'khong-co@example.com', password: 'x' }).expect(401);
    }
    await http.post('/v1/auth/login').set(from('198.51.100.8')).send({ email: 'khong-co@example.com', password: 'x' }).expect(429);
  });

  it('một IP dò nhiều email: bị chặn theo tổng số lần gọi', async () => {
    for (let i = 0; i < 8; i++) {
      await http.post('/v1/auth/login').set(from('198.51.100.9')).send({ email: `x${i}@example.com`, password: 'x' }).expect(401);
    }
    await http.post('/v1/auth/login').set(from('198.51.100.9')).send({ email: 'x99@example.com', password: 'x' }).expect(429);
    await http.post('/v1/auth/login').set(from('198.51.100.10')).send({ email: 'x99@example.com', password: 'x' }).expect(401);
  });

  it('đăng nhập đúng xóa đếm sai của cặp IP + email', async () => {
    await registerShop(http, 'Luna', 'l@example.com');
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 2; i++) await http.post('/v1/auth/login').set(from('198.51.100.11')).send({ email: 'l@example.com', password: 'sai' }).expect(401);
      await http.post('/v1/auth/login').set(from('198.51.100.11')).send({ email: 'l@example.com', password: PW }).expect(200);
    }
  });

  it('đăng ký: tối đa 2 tài khoản mỗi IP mỗi giờ (S68); dữ liệu sai không bị tính', async () => {
    const reg = (ip: string, email: string) =>
      http.post('/v1/auth/register').set(from(ip)).send({ email, password: PW, name: 'Chủ', shopName: 'Shop' });
    await http.post('/v1/auth/register').set(from('198.51.100.20')).send({ email: 'sai' }).expect(400);
    await reg('198.51.100.20', 'a1@example.com').expect(201);
    await reg('198.51.100.20', 'a2@example.com').expect(201);
    const r = await reg('198.51.100.20', 'a3@example.com').expect(429);
    expect(r.body.message).toMatch(/1 giờ/);
    await reg('198.51.100.21', 'a3@example.com').expect(201);
    clock.advance(61 * 60_000);
    await reg('198.51.100.20', 'a4@example.com').expect(201);
  });

  it('trang công khai: chặn theo IP mỗi phút; webhook ngân hàng không bị tính', async () => {
    for (let i = 0; i < 5; i++) await http.get('/v1/public/templates').set(from('198.51.100.30')).expect(200);
    const r = await http.get('/v1/public/templates').set(from('198.51.100.30')).expect(429);
    expect(r.headers['retry-after']).toBe('60');
    expect(r.body.code).toBe('TOO_MANY_REQUESTS');
    await http.get('/v1/public/templates').set(from('198.51.100.31')).expect(200);
    for (let i = 0; i < 7; i++) {
      const w = await http.post('/v1/public/webhooks/sepay').set(from('198.51.100.30')).send({});
      expect(w.status).not.toBe(429);
    }
    clock.advance(61_000);
    await http.get('/v1/public/templates').set(from('198.51.100.30')).expect(200);
  });

  it('viết hoa đường dẫn không lách được giới hạn; webhook viết hoa vẫn không bị tính', async () => {
    const urls = ['/v1/public/templates', '/v1/PUBLIC/templates', '/V1/Public/Templates', '/v1/pubLic/templates', '/v1/public/TEMPLATES'];
    for (const u of urls) await http.get(u).set(from('198.51.100.60')).expect(200);
    await http.get('/V1/PUBLIC/TEMPLATES').set(from('198.51.100.60')).expect(429);
    for (let i = 0; i < 7; i++) expect((await http.post('/v1/Public/Webhooks/sepay').set(from('198.51.100.60')).send({})).status).not.toBe(429);
  });

  it('đổi địa chỉ IPv6 trong cùng một mạng /64 không có thêm lượt', async () => {
    for (let i = 0; i < 5; i++) await http.get('/v1/public/templates').set(from(`2001:db8:5:6::${i + 1}`)).expect(200);
    await http.get('/v1/public/templates').set(from('2001:db8:5:6:abcd::1')).expect(429);
    await http.get('/v1/public/templates').set(from('2001:db8:5:7::1')).expect(200);
  });

  it('ảnh Kho mẫu đếm riêng: hết lượt xem ảnh vẫn gọi được trang công khai, và ngược lại (S412)', async () => {
    const image = (ip: string) => http.get('/v1/public/templates/spa/images/0?v=photo3').set(from(ip));
    for (let i = 0; i < 8; i++) await image('198.51.100.50').expect(200);
    const r = await image('198.51.100.50').expect(429);
    expect(r.headers['retry-after']).toBe('60');
    for (let i = 0; i < 5; i++) await http.get('/v1/public/templates').set(from('198.51.100.50')).expect(200);
    await http.get('/v1/public/templates').set(from('198.51.100.50')).expect(429);
    clock.advance(61_000);
    await image('198.51.100.50').expect(200);
  });

  it('IP khách lấy từ X-Forwarded-For mà proxy tin cậy ghi: khách tự khai thêm IP phía trước không lách được', async () => {
    // Proxy nối IP thật vào cuối chuỗi; phần khách tự ghi nằm trước nên bị bỏ qua.
    for (let i = 0; i < 5; i++) await http.get('/v1/public/templates').set(from(`10.9.9.${i}, 198.51.100.40`)).expect(200);
    await http.get('/v1/public/templates').set(from('1.2.3.4, 198.51.100.40')).expect(429);
  });

  it('parseTrustProxy', () => {
    expect(parseTrustProxy(undefined)).toBe('loopback, uniquelocal');
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('10.0.0.5')).toBe('10.0.0.5');
  });
});
