import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { addMember, createTestApp, registerShop, resetDb, verifyEmail } from './helpers';

/** S87: phát hành, quay lại bản cũ và nạp Credit cần người thao tác đã xác minh email. */
describe('Cần email đã xác minh', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(resetDb);

  it('chưa xác minh: sửa nháp được, phát hành và quay lại bản cũ bị chặn; xác minh xong thì được', async () => {
    const s = await registerShop(http, 'Luna', undefined, undefined, { verified: false });
    const d = await http.get(`/v1/manage/apps/${s.appId}/draft`).set(s.h).expect(200);
    await http.put(`/v1/manage/apps/${s.appId}/draft`).set(s.h).send({ revision: d.body.revision, config: d.body.config }).expect(200);
    const r = await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(403);
    expect(r.body).toEqual({ code: 'EMAIL_NOT_VERIFIED', message: expect.stringMatching(/Xác minh email trước khi phát hành/) });
    await http.post(`/v1/manage/apps/${s.appId}/releases/1/rollback`).set(s.h).expect(403);

    await verifyEmail(s.userId);
    await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
    await http.post(`/v1/manage/apps/${s.appId}/releases`).set(s.h).expect(201);
    await http.post(`/v1/manage/apps/${s.appId}/releases/1/rollback`).set(s.h).expect(200);
  });

  it('xét theo người thao tác: ADMIN đã xác minh phát hành được dù OWNER chưa xác minh', async () => {
    const owner = await registerShop(http, 'Luna', undefined, undefined, { verified: false });
    const adm = await registerShop(http, 'Khác');
    await addMember(owner.merchantId, adm.userId, 'ADMIN');
    await http.post(`/v1/manage/apps/${owner.appId}/releases`).set(owner.h).expect(403);
    await http
      .post(`/v1/manage/apps/${owner.appId}/releases`)
      .set({ authorization: `Bearer ${adm.accessToken}`, 'x-merchant-id': owner.merchantId })
      .expect(201);
  });

  it('ví Credit: chưa xác minh thì vẫn xem số dư nhưng không có mã và tài khoản nạp', async () => {
    const s = await registerShop(http, 'Luna', undefined, undefined, { verified: false });
    const w = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    expect(w).toMatchObject({ balance: 0, emailVerified: false, topupCode: null, topup: null });
    await verifyEmail(s.userId);
    const v = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
    expect(v.emailVerified).toBe(true);
    expect(v.topupCode).toMatch(/^NAP/);
    expect(v.topup.content).toBe(v.topupCode);
  });
});
