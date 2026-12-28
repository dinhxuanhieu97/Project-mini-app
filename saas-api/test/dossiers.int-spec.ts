import { disableFeature } from './feature-fixture';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { addMember, adminSql, createTestApp, expectPaging, publishDraft, registerShop, resetDb, setMerchantStatus, type Shop } from './helpers';

const manage = '/v1/manage/dossiers';
const lookupPath = '/v1/public/dossiers/lookup';
const dossier = (over: Record<string, unknown> = {}) => ({
  code: 'H56.241221-0001', procedureName: 'Cấp bản sao trích lục khai sinh', receivedOn: '2026-12-21',
  dueOn: '2026-12-24', phoneLast4: '6789', applicantName: 'Người nộp thử', ...over,
});
let ipSeq = 0;
const nextIp = () => `198.51.100.${++ipSeq}`;

describe('Tra cứu hồ sơ', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let owner: Shop;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(async () => {
    await resetDb();
    owner = await registerShop(http);
    await publishDraft(http, owner.appId, owner.h);
  });

  const create = (s: Shop, body: Record<string, unknown> = dossier()) => http.post(manage).set(s.h).send(body);
  const list = (s: Shop, query: object = {}) => http.get(manage).set(s.h).query(query);
  const lookup = (s: Shop, code: string, phoneLast4: string, ip = nextIp()) =>
    http.post(lookupPath).query({ merchantId: s.merchantId }).set('X-Forwarded-For', ip).send({ code, phoneLast4 });
  const importCsv = (s: Shop, csv: string, apply = false) => http.post(manage + '/import').set(s.h).send({ csv, apply });

  it('tắt tra cứu vẫn xem hồ sơ đã nhập', async () => {
    await create(owner).expect(201);
    await disableFeature(owner,'dossiers');
    for (const r of [create(owner),importCsv(owner,''),lookup(owner,dossier().code,'6789')])
      expect((await r.expect(403)).body.code).toBe('FEATURE_DISABLED');
    expect((await list(owner).expect(200)).body.items).toHaveLength(1);
  });

  it('tra đúng mã (không phân biệt hoa thường, khoảng trắng) và 4 số cuối, không lộ tên người nộp', async () => {
    const created = await create(owner).expect(201);
    expect(created.body).toMatchObject({ code: 'H56.241221-0001', status: 'received', applicantName: 'Người nộp thử', phoneLast4: '6789' });
    const found = await lookup(owner, ' h56.241221 -0001 ', '6789').expect(200).expect('Cache-Control', /no-store/);
    expect(found.body).toEqual({
      code: 'H56.241221-0001', procedureName: 'Cấp bản sao trích lục khai sinh', status: 'received',
      receivedOn: '2026-12-21', dueOn: '2026-12-24', note: null, updatedAt: expect.any(String),
    });
    expect(JSON.stringify(found.body)).not.toContain('Người nộp thử');
  });

  it('sai mã và sai 4 số cuối trả cùng một lỗi', async () => {
    await create(owner).expect(201);
    const wrongCode = await lookup(owner, 'H56.241221-0002', '6789').expect(404);
    const wrongPhone = await lookup(owner, 'H56.241221-0001', '0000').expect(404);
    expect(wrongCode.body.code).toBe('DOSSIER_NOT_FOUND');
    expect(wrongPhone.body).toEqual(wrongCode.body);
    await lookup(owner, 'H56.241221-0001', '67').expect(400)
      .expect(({ body }) => expect(body.issues.map((i: { path: string[] }) => i.path)).toEqual([['phoneLast4']]));
  });

  it('sai 4 số cuối 5 lần thì khóa mã đó 1 giờ, như không tìm thấy; hết giờ hoặc tra đúng thì mở lại', async () => {
    await create(owner).expect(201);
    await create(owner, dossier({ code: 'H56.241221-0002' })).expect(201);
    for (let i = 0; i < 5; i++) await lookup(owner, 'H56.241221-0001', String(1000 + i)).expect(404);
    const locked = await lookup(owner, 'H56.241221-0001', '6789').expect(404);
    expect(locked.body.code).toBe('DOSSIER_NOT_FOUND');
    await lookup(owner, 'H56.241221-0002', '6789').expect(200);
    await adminSql("UPDATE dossiers SET lookup_failed_at = now() - interval '61 minutes' WHERE receipt_code = 'H56.241221-0001'");
    await lookup(owner, 'H56.241221-0001', '6789').expect(200);
    const { rows } = await adminSql("SELECT lookup_failures FROM dossiers WHERE receipt_code = 'H56.241221-0001'");
    expect(rows[0].lookup_failures).toBe(0);
  });

  it('chặn quá 30 lần tra trong 10 phút từ một IP', async () => {
    const ip = nextIp();
    for (let i = 0; i < 30; i++) await lookup(owner, `X${i}-000`, '1234', ip).expect(404);
    const blocked = await lookup(owner, 'X99-000', '1234', ip).expect(429);
    expect(blocked.body.code).toBe('TOO_MANY_LOOKUPS');
    expect(blocked.headers['retry-after']).toBe('600');
    await lookup(owner, 'X99-000', '1234').expect(404);
  });

  it('cửa hàng khác không xem, sửa, xóa hay tra được hồ sơ; cùng mã ở hai cửa hàng là hai hồ sơ', async () => {
    const other = await registerShop(http);
    await publishDraft(http, other.appId, other.h);
    const mine = (await create(owner).expect(201)).body;
    expect((await list(other).expect(200)).body.items).toEqual([]);
    await http.put(manage + '/' + mine.id).set(other.h).send(dossier({ status: 'ready' })).expect(404);
    await http.delete(manage + '/' + mine.id).set(other.h).expect(404);
    await lookup(other, mine.code, '6789').expect(404);
    await create(other, dossier({ phoneLast4: '1111', procedureName: 'Thủ tục của cửa hàng khác' })).expect(201);
    await importCsv(other, 'Mã biên nhận;Tên thủ tục;Ngày nhận;Số điện thoại;Trạng thái\nH56.241221-0001;Đổi tên;21/12/2026;0911111111;Có kết quả\n', true)
      .expect(200).expect(({ body }) => expect(body).toMatchObject({ applied: true, created: 0, updated: 1 }));
    await lookup(owner, mine.code, '6789').expect(200).expect(({ body }) => {
      expect(body.procedureName).toBe('Cấp bản sao trích lục khai sinh');
      expect(body.status).toBe('received');
    });
  });

  it('nhân viên chỉ xem; chủ và quản trị thêm, sửa, xóa, nhập file; người ngoài không xem được', async () => {
    const staff = await registerShop(http);
    const admin = await registerShop(http);
    const forOwner = (s: Shop) => ({ ...s.h, 'x-merchant-id': owner.merchantId });
    await http.get(manage).set(forOwner(admin)).expect(403).expect(({ body }) => expect(body.code).toBe('NOT_A_MEMBER'));
    await addMember(owner.merchantId, staff.userId, 'STAFF');
    await addMember(owner.merchantId, admin.userId, 'ADMIN');
    const made = (await create(owner).expect(201)).body;
    await http.get(manage).set(forOwner(staff)).expect(200).expect(({ body }) => expect(body.items).toHaveLength(1));
    await http.post(manage).set(forOwner(staff)).send(dossier({ code: 'NV-001' })).expect(403);
    await http.put(manage + '/' + made.id).set(forOwner(staff)).send(dossier({ status: 'ready' })).expect(403);
    await http.delete(manage + '/' + made.id).set(forOwner(staff)).expect(403);
    await http.post(manage + '/import').set(forOwner(staff)).send({ csv: 'Mã biên nhận\nA\n' }).expect(403);
    await http.put(manage + '/' + made.id).set(forOwner(admin)).send(dossier({ status: 'ready' })).expect(200);
    await http.post(manage).set(forOwner(admin)).send(dossier({ code: 'QT-001' })).expect(201);
  });

  it('báo đúng ô: trùng mã, thiếu lời nhắn khi cần bổ sung, ngày hẹn trước ngày nhận', async () => {
    const first = (await create(owner).expect(201)).body;
    const second = (await create(owner, dossier({ code: 'H56-0002' })).expect(201)).body;
    const paths = (body: { issues?: { path: string[] }[] }) => body.issues?.map((i) => i.path);
    await create(owner, dossier({ code: 'h56.241221-0001' })).expect(409)
      .expect(({ body }) => { expect(body.code).toBe('DOSSIER_CODE_TAKEN'); expect(paths(body)).toEqual([['code']]); });
    await http.put(manage + '/' + second.id).set(owner.h).send(dossier({ code: first.code })).expect(409);
    await create(owner, dossier({ code: 'H56-0003', status: 'supplement' })).expect(400)
      .expect(({ body }) => expect(paths(body)).toEqual([['note']]));
    await create(owner, dossier({ code: 'H56-0004', dueOn: '2026-12-20' })).expect(400)
      .expect(({ body }) => expect(paths(body)).toEqual([['dueOn']]));
    await create(owner, dossier({ code: 'mã có dấu' })).expect(400)
      .expect(({ body }) => expect(paths(body)).toEqual([['code']]));
  });

  it('sửa trạng thái và lời nhắn, người dân thấy ngay; xóa thì không tra được nữa', async () => {
    const made = (await create(owner).expect(201)).body;
    await http.put(manage + '/' + made.id).set(owner.h)
      .send(dossier({ status: 'supplement', note: 'Bổ sung bản sao CCCD.' })).expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'supplement', note: 'Bổ sung bản sao CCCD.' }));
    await lookup(owner, made.code, '6789').expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'supplement', note: 'Bổ sung bản sao CCCD.' }));
    await http.delete(manage + '/' + made.id).set(owner.h).expect(204);
    await http.delete(manage + '/' + made.id).set(owner.h).expect(404);
    await lookup(owner, made.code, '6789').expect(404);
  });

  it('lọc theo trạng thái, tìm theo mã hoặc tên người nộp, chia trang', async () => {
    await create(owner).expect(201);
    await create(owner, dossier({ code: 'B-002', applicantName: 'Trần Văn Bình', status: 'ready' })).expect(201);
    expect((await list(owner, { status: 'ready' }).expect(200)).body.items.map((d: { code: string }) => d.code)).toEqual(['B-002']);
    expect((await list(owner, { q: 'binh' }).expect(200)).body.items.map((d: { code: string }) => d.code)).toEqual(['B-002']);
    expect((await list(owner, { q: 'h56.2412' }).expect(200)).body.items.map((d: { code: string }) => d.code)).toEqual(['H56.241221-0001']);
    const all = (await list(owner).expect(200)).body.items;
    expect(all).toHaveLength(2);
    await list(owner, { status: 'done' }).expect(400);
  });

  it('chia trang: đủ hồ sơ; tìm và lọc đếm riêng', async () => {
    await adminSql(
      `INSERT INTO dossiers (id, merchant_id, receipt_code, procedure_name, received_on, status, phone_last4, applicant_name)
       SELECT gen_random_uuid(), $1, 'HS-' || g, 'Khai sinh', '2026-12-21', CASE WHEN g <= 21 THEN 'received' ELSE 'processing' END, '1234', CASE WHEN g % 2 = 0 THEN 'Trần Bình' ELSE 'Lê An' END
       FROM generate_series(1, 45) g`,
      [owner.merchantId],
    );
    const all = await expectPaging((q) => list(owner, q), 45);
    expect(all.map((d) => d.id)).toEqual(all.map((d) => d.id).sort().reverse());
    expect((await list(owner, { status: 'received', page: 2 }).expect(200)).body).toMatchObject({ total: 21, page: 2, items: [{ status: 'received' }] });
    expect((await list(owner, { q: 'binh', page: 2 }).expect(200)).body).toMatchObject({ total: 22, page: 2 });
  });

  it('nhập file: xem trước báo lỗi theo dòng và không ghi gì; sửa xong thì ghi, nhập lại thì cập nhật theo mã', async () => {
    const bad = [
      'Mã biên nhận;Tên thủ tục;Ngày nhận;Ngày hẹn trả;Trạng thái;Số điện thoại;Người nộp;Ghi chú;Cột lạ',
      'HS-001;Đăng ký kết hôn;21/12/2026;24/12/2026;Đang giải quyết;0912 345 678;Lê Thị A;;x',
      'HS-002;Chứng thực bản sao;31/02/2026;;;0912345679;;;',
      'HS-001;Trùng mã;21/12/2026;;;0912345670;;;',
      'HS-003;Xác nhận cư trú;2026-12-21;;Đã xong;12;;;',
      'HS-004;Cần bổ sung không lời nhắn;21/12/2026;;Cần bổ sung;0900000004;;;',
    ].join('\n');
    const preview = (await importCsv(owner, bad, true).expect(200)).body;
    expect(preview.applied).toBe(false);
    expect(preview.ignoredColumns).toEqual(['Cột lạ']);
    expect(preview.errors.map((e: { line: number; column?: string }) => [e.line, e.column])).toEqual([
      [3, 'Ngày nhận'], [4, 'Mã biên nhận'], [5, 'Trạng thái'], [5, 'Số điện thoại'], [6, 'Ghi chú'],
    ]);
    expect((await list(owner).expect(200)).body.items).toEqual([]);

    const good = [
      'Mã biên nhận;Tên thủ tục;Ngày nhận;Ngày hẹn trả;Trạng thái;Số điện thoại;Người nộp',
      'hs-001;Đăng ký kết hôn;21/12/2026;24/12/2026;Đang giải quyết;0912 345 678;Lê Thị A',
      'HS-002;Chứng thực bản sao;2026-12-20;;;345679;',
    ].join('\r\n');
    expect((await importCsv(owner, good).expect(200)).body).toMatchObject({ applied: false, created: 2, updated: 0, errors: [] });
    expect((await list(owner).expect(200)).body.items).toEqual([]);
    expect((await importCsv(owner, good, true).expect(200)).body).toMatchObject({ applied: true, created: 2, updated: 0, unchanged: 0 });
    await lookup(owner, 'HS-001', '5678').expect(200)
      .expect(({ body }) => expect(body).toMatchObject({ status: 'processing', receivedOn: '2026-12-21', dueOn: '2026-12-24' }));
    await lookup(owner, 'HS-002', '5679').expect(200).expect(({ body }) => expect(body.status).toBe('received'));

    const again = good.replace('Đang giải quyết', 'Có kết quả');
    expect((await importCsv(owner, again, true).expect(200)).body).toMatchObject({ applied: true, created: 0, updated: 1, unchanged: 1 });
    await lookup(owner, 'HS-001', '5678').expect(200).expect(({ body }) => expect(body.status).toBe('ready'));
    await importCsv(owner, 'Tên thủ tục\nA\n').expect(200)
      .expect(({ body }) => expect(body.errors.map((e: { message: string }) => e.message)).toEqual([
        'Thiếu cột “Mã biên nhận”.', 'Thiếu cột “Ngày nhận”.', 'Thiếu cột “Số điện thoại”.',
      ]));
  });

  it('chặn tra ở cửa hàng chưa xuất bản hoặc tạm ngưng', async () => {
    const draft = await registerShop(http);
    await create(draft).expect(201);
    await lookup(draft, 'H56.241221-0001', '6789').expect(404).expect(({ body }) => expect(body.code).not.toBe('DOSSIER_NOT_FOUND'));
    await create(owner).expect(201);
    await setMerchantStatus(owner.merchantId, 'suspended');
    await lookup(owner, 'H56.241221-0001', '6789').expect(404);
  });
});
