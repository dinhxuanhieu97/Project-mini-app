import { disableFeature } from './feature-fixture';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AlertsService } from '../src/alerts/alerts.service';
import { addMember, adminSql, appRoleClient, createTestApp, expectPaging, NoVerifyMailSender, publishDraft, registerShop, resetDb, setMerchantStatus, type Shop } from './helpers';

const manage = '/v1/manage/feedback';
const publicPath = '/v1/public/feedback';
const topics = ['Góp ý', 'Phản ánh', 'Khác'];
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
const input = () => ({
  clientRef: randomUUID(), topic: 'Góp ý', content: 'Đề nghị sửa đèn chiếu sáng.',
  customer: { name: 'Người gửi thử', phone: '0900000000' }, consent: true,
});

describe('Phản ánh, kiến nghị', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let owner: Shop;
  const mailer = new NoVerifyMailSender();

  beforeAll(async () => {
    app = await createTestApp({ mailer, quotaBytes: 60 });
    http = request(app.getHttpServer());
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(async () => {
    await resetDb();
    owner = await registerShop(http);
    await publishDraft(http, owner.appId, owner.h);
  });

  const settings = (s: Shop, enabled = true) => http.put(manage + '/settings').set(s.h).send({ enabled, topics });
  const send = (s: Shop, data: ReturnType<typeof input> & { imageIds?: string[] } = input(), ip = '203.0.113.10') =>
    http.post(publicPath).query({ merchantId: s.merchantId }).set('X-Forwarded-For', ip).send(data);
  const receipt = (s: Shop, ref: string) => http.get(publicPath + '/' + ref).query({ merchantId: s.merchantId });
  const upload = (s: Shop, data = png) =>
    http.post(publicPath + '/images').query({ merchantId: s.merchantId }).type('image/png').send(data);
  const list = (s: Shop) => http.get(manage).set(s.h);

  it('tắt phản ánh vẫn xem phiếu cũ', async () => {
    await settings(owner).expect(200);
    const data = input();
    await send(owner,data).expect(201);
    await disableFeature(owner,'feedback');
    for (const r of [settings(owner),send(owner),upload(owner)])
      expect((await r.expect(403)).body.code).toBe('FEATURE_DISABLED');
    await receipt(owner,data.clientRef).expect(200);
    await list(owner).expect(200);
  });

  it('nhận mã PA, gửi đồng thời cùng mã chỉ tạo một phiếu, xem lại không lộ tên và số điện thoại', async () => {
    await settings(owner).expect(200);
    const data = input();
    const [first, retry] = await Promise.all([send(owner, data).expect(201), send(owner, data).expect(201)]);
    expect(first.body.code).toMatch(/^PA-[23456789A-HJ-NP-Z]{6}$/);
    expect(retry.body).toEqual(first.body);
    expect((await list(owner).query({ status: 'new' }).expect(200)).body.items).toHaveLength(1);
    expect((await list(owner).query({ status: 'answered' }).expect(200)).body).toMatchObject({ items: [], total: 0, page: 1 });
    expect((await http.get(manage + '/summary').set(owner.h).expect(200)).body).toMatchObject({ newCount: 1, latest: { code: first.body.code } });
    const result = await receipt(owner, data.clientRef).expect(200);
    expect(result.body).toMatchObject({ code: first.body.code, topic: data.topic, content: data.content, status: 'new' });
    for (const response of [result, first, retry]) {
      expect(JSON.stringify(response.body)).not.toContain(data.customer.name);
      expect(JSON.stringify(response.body)).not.toContain(data.customer.phone);
    }
  });

  it('cửa hàng khác không đọc hoặc sửa được phiếu, không đọc, xóa hoặc gắn được ảnh của cửa hàng gửi', async () => {
    const other = await registerShop(http);
    await publishDraft(http, other.appId, other.h);
    await settings(owner).expect(200);
    await settings(other).expect(200);
    const image = (await upload(owner).expect(201)).body;
    const data = { ...input(), imageIds: [image.id] };
    await send(owner, data).expect(201);
    const ticket = (await list(owner).expect(200)).body.items[0];
    expect((await list(other).expect(200)).body.items).toEqual([]);
    await receipt(other, data.clientRef).expect(404);
    await http.put(manage + '/' + ticket.id).set(other.h).send({ status: 'in_progress' }).expect(404);
    await http.delete('/v1/manage/media/' + image.id).set(other.h).expect(404);
    const manageImagePath = manage + '/' + ticket.id + '/images/' + image.id;
    await http.get(manageImagePath).set(other.h).expect(404);
    await http.get(manageImagePath).set(owner.h).expect(200).expect('Content-Type', /image\/png/);
    const imagePath = publicPath + '/' + data.clientRef + '/images/' + image.id;
    await http.get(imagePath).query({ merchantId: other.merchantId }).expect(404);
    await http.get('/v1/public/media/' + owner.merchantId + '/' + image.id).expect(404);
    await send(other, { ...input(), imageIds: [image.id] }).expect(400);
    await send(owner, { ...input(), imageIds: [image.id] }).expect(400);
  });

  it('chia trang: đủ phiếu, lọc trạng thái đếm riêng', async () => {
    await adminSql(
      `INSERT INTO feedback_tickets (id, merchant_id, code, client_ref, topic, content, customer_name, customer_phone, status)
       SELECT gen_random_uuid(), $1, 'PA-' || translate(lpad(g::text, 6, '0'), '01', 'AB'), gen_random_uuid(), 'Góp ý', 'Nội dung', 'K', '0912345678', CASE WHEN g <= 21 THEN 'new' ELSE 'in_progress' END
       FROM generate_series(1, 41) g`,
      [owner.merchantId],
    );
    const all = await expectPaging((q) => list(owner).query(q), 41);
    expect(all.map((t) => t.id)).toEqual(all.map((t) => t.id).sort().reverse());
    expect((await list(owner).query({ status: 'new', page: 2 }).expect(200)).body).toMatchObject({ total: 21, page: 2, items: [{ status: 'new' }] });
  });

  it('nhân viên chỉ xem, chủ và quản trị trả lời được, người ngoài không được xem', async () => {
    const staff = await registerShop(http);
    const admin = await registerShop(http);
    await addMember(owner.merchantId, staff.userId, 'STAFF');
    const forOwner = (s: Shop) => ({ ...s.h, 'x-merchant-id': owner.merchantId });
    await http.get(manage).set(forOwner(admin)).expect(403).expect(({ body }) => expect(body.code).toBe('NOT_A_MEMBER'));
    await addMember(owner.merchantId, admin.userId, 'ADMIN');
    await settings(owner).expect(200);
    await send(owner).expect(201);
    const staffList = await http.get(manage).set(forOwner(staff)).expect(200);
    const path = manage + '/' + staffList.body.items[0].id;
    await http.put(manage + '/settings').set(forOwner(staff)).send({ enabled: false, topics }).expect(403);
    await http.put(path).set(forOwner(staff)).send({ status: 'answered', reply: 'Đã xử lý.' }).expect(403);
    await http.put(path).set(forOwner(admin)).send({ status: 'answered', reply: 'Đã xử lý.' }).expect(200);
    await http.put(path).set(owner.h).send({ status: 'answered', reply: 'Đèn đã sáng lại.' }).expect(200);
  });

  it('chặn lần gửi thứ sáu cùng số điện thoại và chặn vượt giới hạn IP', async () => {
    await settings(owner).expect(200);
    const ip = '203.0.113.29';
    const results = await Promise.all(Array.from({ length: 6 }, () => send(owner, input(), ip)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 201, 429]);
    expect(results.find((r) => r.status === 429)?.body.code).toBe('TOO_MANY_FEEDBACK');
    for (let i = 6; i < 100; i++) await send(owner, input(), ip).expect(429);
    await send(owner, { ...input(), customer: { name: 'Khách mới', phone: '0911111111' } }, ip)
      .expect(429).expect(({ body }) => expect(body.code).toBe('TOO_MANY_FEEDBACK'));
    await send(owner, { ...input(), customer: { name: 'Khách mới', phone: '0911111111' } }, '203.0.113.30').expect(201);
  });

  it('từ chối file quá cỡ, file giả ảnh, quá ba ảnh và xác nhận thiếu đồng ý', async () => {
    await settings(owner).expect(200);
    await upload(owner, Buffer.alloc(3 * 1024 * 1024 + 1)).expect(413)
      .expect(({ body }) => expect(body.code).toBe('FILE_TOO_LARGE'));
    await upload(owner, Buffer.from('không phải ảnh')).expect(400);
    await send(owner, { ...input(), imageIds: Array.from({ length: 4 }, () => randomUUID()) }).expect(400);
    await send(owner, { ...input(), consent: false }).expect(400);
  });

  it('tính ảnh phản ánh vào hạn mức và vẫn nhận phiếu không kèm ảnh khi đầy', async () => {
    await settings(owner).expect(200);
    await upload(owner).expect(201);
    await upload(owner).expect(413).expect(({ body }) => {
      expect(body.code).toBe('QUOTA_EXCEEDED');
      expect(body.message).toContain('không kèm ảnh');
    });
    await send(owner).expect(201);
    // Người lạ gửi đầy phần của mình, cửa hàng vẫn tải ảnh được.
    await http.post('/v1/manage/media').set(owner.h).type('image/png').send(png).expect(201);
  });

  it('ảnh tải lên quá 1 giờ chưa gắn phiếu thì tự xóa, trả lại chỗ; ảnh đã gắn phiếu và ảnh cửa hàng giữ nguyên', async () => {
    await settings(owner).expect(200);
    const backdate = () => adminSql("UPDATE media SET created_at = created_at - interval '61 minutes'");
    const shopImage = (await http.post('/v1/manage/media').set(owner.h).type('image/png').send(png).expect(201)).body.id;
    const stale = (await upload(owner).expect(201)).body.id;
    await upload(owner).expect(413);
    await backdate();
    const kept = (await upload(owner).expect(201)).body.id;
    const ids = async () => (await adminSql('SELECT id FROM media ORDER BY id')).rows.map((r: { id: string }) => r.id);
    expect(await ids()).toEqual([shopImage, kept].sort());
    await send(owner, { ...input(), imageIds: [stale] }).expect(400);
    await send(owner, { ...input(), imageIds: [kept] }).expect(201);
    await backdate();
    await upload(owner).expect(413);
    expect(await ids()).toEqual([shopImage, kept].sort());
  });

  it('kho đầy thì ảnh bỏ dở vẫn được dọn dù lượt tải đó bị từ chối', async () => {
    await settings(owner).expect(200);
    await upload(owner).expect(201);
    for (let i = 0; i < 5; i++) await http.post('/v1/manage/media').set(owner.h).type('image/png').send(png).expect(201);
    await adminSql("UPDATE media SET created_at = created_at - interval '61 minutes' WHERE source = 'feedback'");
    await adminSql("UPDATE media SET size_bytes = 12 WHERE source = 'shop'");
    await upload(owner).expect(413);
    expect((await adminSql("SELECT id FROM media WHERE source = 'feedback'")).rows).toEqual([]);
  });

  it('mặc định tắt, báo đúng ô chủ đề, chặn cửa hàng chưa xuất bản hoặc tạm ngưng', async () => {
    const config = (s: Shop) => http.get(publicPath + '/settings').query({ merchantId: s.merchantId });
    await config(owner).expect(200, { enabled: false, topics });
    await send(owner).expect(409).expect(({ body }) => expect(body.code).toBe('FEEDBACK_UNAVAILABLE'));
    await upload(owner).expect(409).expect(({ body }) => expect(body.code).toBe('FEEDBACK_UNAVAILABLE'));
    await settings(owner).expect(200);
    await config(owner).expect(200, { enabled: true, topics });
    await send(owner, { ...input(), topic: 'Chủ đề khác' }).expect(400)
      .expect(({ body }) => expect(body.issues.map((issue: { path: string[] }) => issue.path)).toEqual([['topic']]));
    const draft = await registerShop(http);
    await config(draft).expect(404);
    await setMerchantStatus(owner.merchantId, 'suspended');
    await send(owner).expect(404);
  });

  it('bắt buộc có câu trả lời ở trạng thái cuối, chặn chuyển sai và công khai kết quả theo mã', async () => {
    await settings(owner).expect(200);
    const data = input();
    await send(owner, data).expect(201);
    const path = manage + '/' + (await list(owner)).body.items[0].id;
    await http.put(path).set(owner.h).send({ status: 'answered' }).expect(400);
    await http.put(path).set(owner.h).send({ status: 'in_progress' }).expect(200);
    await http.put(path).set(owner.h).send({ status: 'answered', reply: 'Đã thay bóng đèn.' }).expect(200);
    await http.put(path).set(owner.h).send({ status: 'rejected', reply: 'Đã xem.' }).expect(409)
      .expect(({ body }) => { expect(body.code).toBe('INVALID_TRANSITION'); expect(body.message).toContain('Đã trả lời'); });
    await receipt(owner, data.clientRef).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ status: 'answered', reply: 'Đã thay bóng đèn.' });
      expect(body.repliedAt).toBeTruthy();
    });
  });

  it('xếp đúng một thư báo, che số điện thoại và ghi lịch sử chuông', async () => {
    await settings(owner).expect(200);
    await http.put('/v1/manage/alerts').set(owner.h).send({
      enabled: true, smtpHost: 'smtp.example.com', smtpPort: 465, smtpUser: 'sender@example.com',
      smtpPassword: 'mail-secret', password: owner.password, recipients: ['office@example.com'], onNewOrder: true, onPaid: true, onBooking: true,
    }).expect(200);
    const data = input();
    await send(owner, data).expect(201);
    await send(owner, data).expect(201);
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.merchant_id', $1, false)", [owner.merchantId]);
      expect((await c.query("SELECT type FROM alert_events WHERE type = 'feedback_new'")).rows).toEqual([{ type: 'feedback_new' }]);
    } finally {
      await c.end();
    }
    await app.get(AlertsService).dispatchDue();
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.message.text).toContain('http://portal.test/feedback');
    expect(mailer.sent[0]?.message.text).not.toContain(data.customer.phone);
    await http.get('/v1/manage/alerts/history').set(owner.h).expect(200)
      .expect(({ body }) => expect(body.items).toEqual([expect.objectContaining({ kind: 'feedback', status: 'new' })]));
  });

  it('ẩn ảnh phản ánh khỏi thư viện, giữ ảnh đã gắn khi dọn và cho người gửi xem lại ảnh', async () => {
    await settings(owner).expect(200);
    const image = (await upload(owner).expect(201)).body;
    const data = { ...input(), imageIds: [image.id] };
    await send(owner, data).expect(201);
    await http.get('/v1/manage/media').set(owner.h).expect(200, { items: [] });
    await http.post('/v1/manage/media/cleanup?dryRun=false').set(owner.h).expect(201, { orphans: [], deleted: 0 });
    await http.get(publicPath + '/' + data.clientRef + '/images/' + image.id).query({ merchantId: owner.merchantId }).expect(200)
      .expect('Content-Type', /image\/png/);
  });
});
