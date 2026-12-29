import type { NestExpressApplication } from '@nestjs/platform-express';
import { testMigration } from './migration-fixture';
import request from 'supertest';
import { AlertDispatcher } from '../src/alerts/alert-dispatcher';
import { ALERT_OPTIONS } from '../src/tokens';
import { adminSql, appRoleClient, createTestApp, NoVerifyMailSender, publishDraft, registerShop, resetDb, TEST_PLATFORM_SMTP, TestClock, type Shop } from './helpers';
import { operator } from './platform-fixture';

const base = '/v1/platform/miniapps';
const mailer = new NoVerifyMailSender();
const clock = new TestClock();
let app: NestExpressApplication;
let http: ReturnType<typeof request>;
let a: Awaited<ReturnType<typeof operator>>;
let shop: Shop;
const path = () => base + '/' + shop.merchantId;
const detail = async () => (await http.get(path()).set(a.h).expect(200)).body;
const save = (version: string, status = 'helping', note = 'Gọi lại ngày mai') =>
  http.put(path() + '/support').set(a.h).send({ version, status, note });
const publish = (s = shop) => publishDraft(http, s.appId, s.h);
const tick = () => app.get(AlertDispatcher).tick();

beforeAll(async () => {
  app = await createTestApp({ platformSmtp: true, mailer, alertClock: clock });
  app.get(ALERT_OPTIONS).adminUrl = 'https://admin.test/';
  await app.listen(0, '127.0.0.1');
  http = request(app.getHttpServer());
});
afterAll(async () => app?.close());
beforeEach(async () => {
  await resetDb();
  mailer.failWith = null;
  a = await operator(http);
  shop = await registerShop(http, 'Tiệm Sớm Mai');
  await publish();
  mailer.sent.length = 0;
});

it('phiên Portal bị chặn cả ba đường, kể cả chủ cửa hàng và thành viên đội dùng Portal', async () => {
  for (const h of [shop.h, a.portal]) {
    await http.get(base).set(h).expect(403);
    await http.get(path()).set(h).expect(403);
    await http.put(path() + '/support').set(h).send({}).expect(403);
  }
});

it('saas_app không đọc ghi thẳng, không xem bản phát hành hoặc gọi hàm hỗ trợ chéo cửa hàng', async () => {
  const c = await appRoleClient();
  try {
    await c.query("SELECT set_config('app.merchant_id',$1,false),set_config('app.user_id',$2,false)", [a.merchantId, a.userId]);
    expect((await c.query('SELECT * FROM app_releases WHERE merchant_id=$1', [shop.merchantId])).rowCount).toBe(0);
    for (const sql of ['SELECT * FROM platform_miniapps', 'DELETE FROM platform_miniapps',
      'SELECT * FROM platform_miniapp_publications', 'SELECT * FROM platform_claim_miniapp_mail(now())',
      "SELECT * FROM platform_miniapp_list('')", 'SELECT * FROM platform_miniapp_detail($1)',
      "SELECT platform_miniapp_support($1,'1:0','ok','')"]) {
      await expect(c.query(sql, sql.includes('$1') ? [shop.merchantId] : [])).rejects.toMatchObject({ code: '42501' });
    }
  } finally { await c.end(); }
});

it('chỉ liệt kê cửa hàng đã xuất bản, tìm không dấu, đếm theo tên trước khi lọc trạng thái', async () => {
  const b = await registerShop(http, 'Tiệm khác');
  await publish(b);
  await save((await detail()).version, 'need_help').expect(200);
  const list = (query: object) => http.get(base).set(a.h).query(query);
  const result = (await list({ status: 'need_help', q: 'tiem', page: 99 }).expect(200)).body;
  expect(result).toMatchObject({ page: 1, total: 1, counts: { new: 1, need_help: 1, helping: 0, ok: 0 },
    items: [{ id: shop.merchantId, name: 'Tiệm Sớm Mai', status: 'need_help', missing: 5, assignee: null }] });
  expect(Object.keys(result.items[0]).sort()).toEqual(['assignee','id','missing','name','publishedAt','status']);
  expect((await list({ q: 'som' })).body.counts.new).toBe(0);
  expect((await list({ q: '%' })).body.total).toBe(0);
  expect((await list({ countsOnly: '1' })).body).toEqual({ counts: result.counts });
  for (const query of [{ status: 'unknown' }, { page: 0 }, { q: 'a'.repeat(255) }]) await list(query).expect(400);
  await http.get(base + '/' + a.merchantId).set(a.h).expect(404);
  await http.put(base + '/' + a.merchantId + '/support').set(a.h).send({ version: '1:0', status: 'ok', note: '' }).expect(404);
});

it('hai người lưu lần đầu chỉ một người được ghi, đúng người nhận và nhật ký không có ghi chú', async () => {
  const b = await operator(http, 'SUPER', 'super@example.com');
  const { version, status } = await detail();
  expect(status).toBe('new');
  const results = await Promise.all([a, b].map(actor => http.put(path() + '/support').set(actor.h)
    .send({ version, status: 'helping', note: actor.email })));
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect(results.find(r => r.status === 409)?.body.code).toBe('REVISION_CONFLICT');
  const actor = results[0]!.status === 200 ? a : b;
  expect(await detail()).toMatchObject({ status: 'helping', note: actor.email, assignee: 'Chủ shop' });
  const log = await adminSql("SELECT actor_id,before,after,reason FROM platform_audit_log WHERE action='miniapp.support' AND merchant_id=$1", [shop.merchantId]);
  expect(log.rows).toMatchObject([{ actor_id: actor.userId, before: { status: 'new' }, after: { status: 'helping' } }]);
  expect(JSON.stringify(log.rows)).not.toContain(actor.email);
});

it('xuất bản lại chỉ mở lại trạng thái ok, chặn lưu trên bản cũ và ghi chú quá dài', async () => {
  const first = await detail();
  await save(first.version, 'new').expect(400);
  await save(first.version, 'ok', 'a'.repeat(2001)).expect(400);
  await save(first.version, 'helping', 'a'.repeat(2000)).expect(200);
  const helping = await detail();
  await publish();
  expect((await detail()).status).toBe('helping');
  await save(helping.version, 'ok').expect(409);
  await save((await detail()).version, 'ok').expect(200);
  expect(await detail()).toMatchObject({ status: 'ok', assignee: null });
  await publish();
  expect(await detail()).toMatchObject({ status: 'new', note: 'Gọi lại ngày mai' });
  expect((await http.get(base).set(a.h)).body.counts.new).toBe(1);
});

it('bảy mục tự kiểm đổi theo dữ liệu đang hiện, không lấy nội dung và khóa Checkout của cửa hàng khác', async () => {
  const id = shop.merchantId;
  await adminSql("UPDATE apps SET template_id='spa' WHERE merchant_id=$1", [id]);
  await adminSql(`INSERT INTO content_items(id,merchant_id,kind,title,data,visible,created_at,updated_at)
    SELECT gen_random_uuid(),id,'branch','Chi nhánh','{"address":"12 Lê Lợi"}',false,created_at,created_at FROM merchants WHERE id=$1`, [id]);
  await adminSql(`INSERT INTO content_items(id,merchant_id,kind,title,data,visible) VALUES
    (gen_random_uuid(),$1,'service','Dịch vụ','{}',false),(gen_random_uuid(),$2,'product','Khác','{}',true)`, [id, a.merchantId]);
  await adminSql(`UPDATE app_releases SET config=jsonb_set(config,'{navigation,items}',
    '[{"page":"home"},{"page":"cart"},{"page":"account"},{"page":"news"},{"page":"services"}]') WHERE merchant_id=$1`, [id]);
  await adminSql("INSERT INTO zalo_apps VALUES ('12345','54321',$1,'secret',now()),('23456','65432',NULL,'shared',now())", [a.merchantId]);
  const checks = { phone: false, address: false, items: false, sample: false, tabs: false, price: false, oa: false };
  expect((await detail()).checks).toEqual(checks);
  await adminSql(`INSERT INTO shop_profiles(merchant_id,data) VALUES($1,'{"phone":"0900000000","contactOnly":true,"zaloOaId":"123456"}')
    ON CONFLICT(merchant_id) DO UPDATE SET data=excluded.data`, [id]);
  await adminSql('UPDATE content_items SET visible=true, updated_at=clock_timestamp() WHERE merchant_id=$1', [id]);
  const d = await detail();
  expect(d.checks).toEqual(Object.fromEntries(Object.keys(checks).map(k => [k, true])));
  expect(d).toMatchObject({ owner: { name: 'Chủ shop', email: shop.email }, phone: '0900000000' });
  expect((await http.get(base).set(a.h)).body.items[0].missing).toBe(0);
  await adminSql("UPDATE shop_profiles SET data=data-'contactOnly' WHERE merchant_id=$1", [id]);
  await adminSql("INSERT INTO zalo_apps VALUES ('34567','76543',$1,'secret',now())", [id]);
  expect((await detail()).checks.price).toBe(true);
  expect(JSON.stringify(await detail())).not.toMatch(/secret|Lê Lợi|Dịch vụ|123456/);
});

it('bỏ qua cửa hàng đã xóa và dọn bảng khi xóa hẳn', async () => {
  await save((await detail()).version).expect(200);
  await http.delete('/v1/manage/shops/' + shop.merchantId).set(shop.h).send({ name: 'Tiệm Sớm Mai', password: shop.password }).expect(200);
  await http.get(path()).set(a.h).expect(404);
  await save('1:1').expect(404);
  expect((await http.get(base).set(a.h)).body.total).toBe(0);
  expect(await tick()).toBe(0);
  await adminSql('SELECT purge_shop_data($1)', [shop.merchantId]);
  expect((await adminSql('SELECT * FROM platform_miniapps WHERE merchant_id=$1', [shop.merchantId])).rowCount).toBe(0);
});

it('xóa member hợp lệ đặt người nhận và người sửa về NULL, vẫn chặn chủ đã xuất bản', async () => {
  const b = await registerShop(http);
  await save((await detail()).version).expect(200);
  await adminSql('UPDATE platform_miniapps SET assignee_id=$1,updated_by=$1 WHERE merchant_id=$2', [b.userId, shop.merchantId]);
  const remove = (s: Shop) => http.post('/v1/platform/users/' + s.userId + '/delete').set(a.h)
    .send({ email: s.email, reason: 'Dọn tài khoản thử', password: a.password, otp: a.codes.shift() });
  await remove(b).expect(200);
  expect((await adminSql('SELECT assignee_id,updated_by FROM platform_miniapps WHERE merchant_id=$1', [shop.merchantId])).rows)
    .toEqual([{ assignee_id: null, updated_by: null }]);
  await remove(shop).expect(409);
});

it('báo ngay đúng đội đang hoạt động, gộp bản mới trong 24 giờ và không báo lại khi không đổi', async () => {
  const b = await operator(http, 'SUPER', 'super@example.com');
  const c = await operator(http, 'ADMIN', 'locked@example.com');
  await adminSql('UPDATE users SET disabled_at=now() WHERE id=$1', [c.userId]);
  mailer.sent.length = 0;
  expect(await tick()).toBe(1);
  const { config, message } = mailer.sent[0]!;
  expect(config).toEqual(TEST_PLATFORM_SMTP);
  expect(message.to.sort()).toEqual([a.email, b.email].sort());
  expect(message.text).toContain('Tiệm Sớm Mai');
  expect(message.text).toContain('https://admin.test/miniapps/' + shop.merchantId);
  expect(message.text).not.toContain(shop.email);
  await publish();
  clock.advance(23 * 3600_000);
  expect(await tick()).toBe(0);
  clock.advance(3600_000);
  expect(await tick()).toBe(1);
  clock.advance(86_400_000);
  expect(await tick()).toBe(0);
});

it('gửi lỗi được thử lại và hai tác vụ đồng thời chỉ gửi một thư', async () => {
  mailer.failWith = 'SMTP';
  expect(await tick()).toBe(0);
  mailer.failWith = null;
  const second = await createTestApp({ mailer, platformSmtp: true, alertClock: clock });
  try {
    second.get(ALERT_OPTIONS).adminUrl = 'https://admin.test';
    clock.advance(3600_000);
    await Promise.all([tick(), second.get(AlertDispatcher).tick()]);
    expect(mailer.sent).toHaveLength(1);
  } finally { await second.close(); }
});

it('mốc khởi tạo của 066 bỏ qua mọi bản cũ nhưng không hoãn thư cho lần xuất bản tiếp theo', async () => {
  await testMigration('066', async (c, apply) => {
    await c.query(`INSERT INTO users(id,email,name) VALUES(gen_random_uuid(),'team@example.com','Admin');
      INSERT INTO platform_admins(user_id,role) SELECT id,'ADMIN' FROM users;
      INSERT INTO merchants(id,name) VALUES(gen_random_uuid(),'Cửa hàng');
      INSERT INTO apps(id,merchant_id,kind,name) SELECT gen_random_uuid(),id,'miniapp',name FROM merchants`);
    const release = (n: number) => c.query(`INSERT INTO app_releases(id,app_id,merchant_id,version,config,runtime_version)
      SELECT gen_random_uuid(),id,merchant_id,$1,'{}',1 FROM apps`, [n]);
    await release(1);
    await release(2);
    await apply();
    const claim = () => c.query('SELECT release_version FROM platform_claim_miniapp_mail(now())');
    expect((await claim()).rows).toEqual([]);
    await release(3);
    expect((await claim()).rows).toEqual([{ release_version: 3 }]);
  });
}, 30000);

it('đếm menu bản đang chạy kể cả nút nhắn tin ở giữa, bỏ giỏ khi chỉ nhận liên hệ', async () => {
  await publish();
  const id = shop.merchantId;
  await adminSql(`INSERT INTO shop_profiles(merchant_id,data) VALUES($1,'{"contactOnly":true,"zaloOaId":"123456"}')
    ON CONFLICT (merchant_id) DO UPDATE SET data=excluded.data`, [id]);
  await adminSql(`UPDATE app_releases SET config='{"navigation":{"items":[{"page":"home"},{"page":"cart"}]}}'
    WHERE merchant_id=$1 AND version=1`, [id]);
  await adminSql(`UPDATE app_releases SET config='{"features":{"miniChat":true},"navigation":{"style":{"shape":"notch"},
    "items":[{"page":"home"},{"page":"news"},{"page":"products"},{"page":"account"}]}}'
    WHERE merchant_id=$1 AND version=2`, [id]);
  expect((await detail()).checks.tabs).toBe(false);
  await adminSql('UPDATE apps SET published_release_id=(SELECT id FROM app_releases WHERE merchant_id=$1 AND version=1) WHERE merchant_id=$1', [id]);
  expect((await detail()).checks.tabs).toBe(true);
});

it('không tính sản phẩm trong danh mục ẩn, không đếm hàng mẫu đang chờ bỏ', async () => {
  const id = shop.merchantId;
  await adminSql("UPDATE apps SET template_id='spa' WHERE merchant_id=$1", [id]);
  await adminSql(`WITH category AS (
    INSERT INTO content_items(id,merchant_id,kind,title,data,visible,created_at,updated_at,staged)
      SELECT gen_random_uuid(),id,'category','Mẫu','{}',false,created_at,created_at,'remove' FROM merchants WHERE id=$1
      RETURNING id)
    INSERT INTO content_items(id,merchant_id,kind,parent_id,title,data)
      SELECT gen_random_uuid(),$1,'product',id,'Hàng','{}' FROM category`, [id]);
  expect((await detail()).checks).toMatchObject({ items: false, sample: true });
  await adminSql("UPDATE content_items SET visible=true WHERE merchant_id=$1 AND kind='category'", [id]);
  expect((await detail()).checks.items).toBe(true);
});
