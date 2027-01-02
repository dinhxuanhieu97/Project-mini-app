import request from 'supertest';
import { FEATURES } from '@saas/schema';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { addMember, adminSql, appRoleClient, createTestApp, registerShop, resetDb, type Shop } from './helpers';
import { operator } from './platform-fixture';
import { disableFeature } from './feature-fixture';

const paidLocks = { members: 'plan', wallet_gateways: 'plan' };
const reason = 'Kiểm tra tính năng';
describe('BR-A10 — bật tắt tính năng', () => {
  let app: NestExpressApplication, http: ReturnType<typeof request>, s: Shop;
  const mailer = new CapturingMailSender();
  beforeAll(async () => {
    app = await createTestApp({ platformSmtp: true, mailer });
    await app.listen(0, '127.0.0.1');
    http = request(app.getHttpServer());
  });
  afterAll(async () => app?.close());
  beforeEach(async () => { await resetDb(); s = await registerShop(http); });
  const shop = (t = s) => '/v1/platform/shops/' + t.merchantId + '/features';
  const user = (t = s) => '/v1/platform/users/' + t.userId + '/features';
  const summary = async (t = s) => (await http.get('/v1/manage/entitlements/summary').set(t.h).expect(200)).body;
  const flags = async (t = s) => (await summary(t)).features;
  const put = (a: Shop, path: string, enabled: boolean | null, extra = {}) =>
    http.put(path + '/bookings').set(a.h).send({ enabled, reason, password: a.password, ...extra });
  it.each(['SUPER', 'ADMIN', null])('S620 quyền theo chủ cửa hàng %s và me', async role => {
    if (role) await adminSql('INSERT INTO platform_admins(user_id,role) VALUES($1,$2)', [s.userId, role]);
    const me = (await http.get('/v1/auth/me').set(s.h).expect(200)).body;
    expect(me.user.isPlatformOwner).toBe(role === 'SUPER');
    expect(await flags()).toEqual({ ...FEATURES, members: role === 'SUPER', wallet_gateways: role === 'SUPER' });
    const b = await registerShop(http, 'Shop khác');
    await addMember(b.merchantId, s.userId, 'ADMIN');
    expect(await flags({ ...s, h: { ...s.h, 'x-merchant-id': b.merchantId } })).toEqual({ ...FEATURES, members: false, wallet_gateways: false });
  });
  it('S620 cài tắt shop và tài khoản thắng SUPER, chủ bị khóa mất quyền mở', async () => {
    await adminSql("INSERT INTO platform_admins(user_id,role) VALUES($1,'SUPER')", [s.userId]);
    const a = await operator(http);
    const read = async () => (await http.get(shop()).set(a.h).expect(200)).body.features;
    for (const d of Object.values(await read())) expect(d).toMatchObject({ enabled: true, source: 'default' });
    await put(a, user(), false).expect(200);
    expect((await read()).bookings).toMatchObject({ enabled: false, source: 'user' });
    await put(a, shop(), false).expect(200);
    expect((await read()).bookings).toMatchObject({ enabled: false, source: 'shop' });
    await adminSql('UPDATE users SET disabled_at=now() WHERE id=$1', [s.userId]);
    expect((await read()).members.enabled).toBe(false);
    expect((await read()).wallet_gateways.enabled).toBe(false);
  });
  it('chỉ khóa hai tính năng bán riêng theo gói', async () => {
    expect(FEATURES).toMatchObject({ members: true, wallet_gateways: true });
    expect(await flags()).toEqual({ ...FEATURES, members: false, wallet_gateways: false });
    expect((await summary()).lockReasons).toEqual(paidLocks);
    const plans = await adminSql("SELECT features FROM plans WHERE key IN ('free','ban-hang')");
    expect(plans.rows).toHaveLength(2);
    for (const plan of plans.rows) expect(plan.features).toMatchObject({ members: false, wallet_gateways: false });
  });
  it('chỉ mở mời trong thời hạn cho đúng cửa hàng, giữ lời mời và quyền quản lý khi hết hạn', async () => {
    const a = await operator(http), b = await registerShop(http, 'Shop khác');
    const invite = (t: Shop, email: string) =>
      http.post('/v1/manage/members/invites').set(t.h).send({ email, role: 'STAFF' });
    const pending = async () => (await summary()).pending;
    expect((await invite(s,b.email).expect(403)).body.code).toBe('FEATURE_DISABLED');
    expect(await pending()).toEqual([]);
    const expiresAt = new Date(Date.now()+3600000).toISOString();
    await http.put(shop()+'/members').set(a.h).send({ enabled: true, expiresAt, reason, password: a.password }).expect(200);
    expect((await invite(b,s.email).expect(403)).body.code).toBe('FEATURE_DISABLED');
    const other = (await invite(s,'khac@example.com').expect(201)).body;
    await invite(s,b.email).expect(201);
    const token = mailer.sent.at(-1)!.message.text.match(/invite\?token=([A-Za-z0-9_-]+)/)![1];
    expect(await pending()).toEqual([]);
    await adminSql("UPDATE feature_grants SET expires_at=now() WHERE merchant_id=$1 AND feature='members'",[s.merchantId]);
    expect((await invite(s,b.email).expect(403)).body.code).toBe('FEATURE_DISABLED');
    expect(await pending()).toEqual(['members']);
    expect((await summary(b)).pending).toEqual([]);
    await http.delete('/v1/manage/members/invites/'+other.id).set(s.h).expect(200);
    await http.post('/v1/auth/invites/accept').set(b.h).send({ token }).expect(200);
    expect(await pending()).toEqual(['members']);
    const list = (await http.get('/v1/manage/members').set(s.h).expect(200)).body;
    expect(list.invites).toEqual([]);
    expect(list.members).toHaveLength(2);
    await http.put('/v1/manage/members/'+b.userId).set(s.h).send({ role: 'ADMIN' }).expect(200);
    await http.get('/v1/manage/profile').set({ ...b.h, 'x-merchant-id': s.merchantId }).expect(200);
    await http.delete('/v1/manage/members/'+b.userId).set(s.h).expect(200);
    expect(await pending()).toEqual([]);
  });
  it.each(['SUPER','ADMIN'])('%s đọc và ghi cả hai đích, kiểm mức 2 và nhật ký', async role => {
    const a = await operator(http, role);
    for (const path of [shop(), user()]) {
      await http.get(path).set(a.h).expect(200);
      for (const h of [s.h, a.portal]) {
        await http.get(path).set(h).expect(403);
        await http.put(path + '/stock').set(h).send({ enabled:false,reason,password:a.password }).expect(403);
      }
      await http.put(path + '/other').set(a.h).send({enabled:false,reason,password:a.password}).expect(404);
      for (const extra of [{reason:''},{password:undefined},{expiresAt:'2020-01-01T00:00:00Z'}])
        await put(a,path,false,extra).expect(400);
      await put(a,path,false).expect(200);
    }
    expect((await http.get('/v1/platform/users/'+s.userId+'/history').set(a.h).expect(200)).body.items).toMatchObject([{action:'feature.set',reason}]);
    const rows = (await adminSql("SELECT actor_role,reason,after FROM platform_audit_log WHERE actor_id=$1 AND action='feature.set'",[a.userId])).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({actor_role:role,reason,after:{feature:'bookings',enabled:false}});
  });
  it('ưu tiên cửa hàng, chủ đầu tiên, gói rồi mặc định, bỏ qua dòng hết hạn và thu hồi', async () => {
    const a = await operator(http), b = await registerShop(http,'Shop khác');
    await addMember(s.merchantId,b.userId,'OWNER');
    const read = async () => (await http.get(shop()).set(a.h).expect(200)).body.features.bookings;
    expect(await read()).toMatchObject({enabled:true,source:'default'});
    await adminSql(`UPDATE plans SET features=features || '{"bookings":false}'::jsonb WHERE key='free'`);
    try {
      expect(await read()).toMatchObject({enabled:false,source:'plan'});
      expect((await summary()).lockReasons).toEqual({ ...paidLocks, bookings: 'plan' });
      await put(a,user(b),false).expect(200);
      expect((await summary(b)).lockReasons).toEqual({ ...paidLocks, bookings: 'admin' });
      await put(a,user(),true).expect(200);
      expect((await http.get(user()).set(a.h)).body.shops).toMatchObject([{id:s.merchantId,name:'Luna Spa'}]);
      expect((await http.get(user(b)).set(a.h)).body.shops).toMatchObject([{id:b.merchantId}]);
      expect(await read()).toMatchObject({enabled:true,source:'user'});
      const expiresAt = new Date(Date.now()+3600000).toISOString();
      await put(a,shop(),false,{expiresAt}).expect(200);
      expect(await read()).toMatchObject({enabled:false,source:'shop',expiresAt});
      expect((await summary()).lockReasons).toEqual({ ...paidLocks, bookings: 'admin' });
      await adminSql("UPDATE feature_grants SET expires_at=now() WHERE merchant_id=$1",[s.merchantId]);
      expect((await flags()).bookings).toBe(true);
      expect((await summary()).lockReasons).toEqual(paidLocks);
      expect((await flags(b)).bookings).toBe(false);
      await put(a,user(),null).expect(200);
      expect(await read()).toMatchObject({enabled:false,source:'plan'});
      expect((await summary()).lockReasons).toEqual({ ...paidLocks, bookings: 'plan' });
      expect((await flags()).bookings).toBe(false);
    } finally { await adminSql("UPDATE plans SET features=features - 'bookings' WHERE key='free'"); }
  });
  it('không cho phiên thường đọc, ghi bảng hay gọi thẳng hàm ghi', async () => {
    await disableFeature(s,'stock');
    const c = await appRoleClient();
    try {
      await c.query("SELECT set_config('app.user_id',$1,false),set_config('app.merchant_id',$2,false)",[s.userId,s.merchantId]);
      expect((await c.query('SELECT * FROM feature_grants')).rows).toHaveLength(0);
      await expect(c.query('DELETE FROM feature_grants')).rejects.toMatchObject({code:'42501'});
      await expect(c.query("SELECT platform_set_feature($1,NULL,'stock',true,NULL,'thử')",[s.merchantId])).rejects.toMatchObject({code:'42501'});
    } finally {await c.end();}
  });
  it('hai người cùng đổi chỉ còn một dòng chưa thu hồi, không đổi shop khác', async () => {
    const a = await operator(http), b = await operator(http,'SUPER','boss@example.com');
    await Promise.all([put(a,shop(),true).expect(200),put(b,shop(),false).expect(200)]);
    expect((await adminSql('SELECT * FROM feature_grants WHERE revoked_at IS NULL')).rows).toHaveLength(1);
    expect((await flags({ ...b, h: b.portal })).bookings).toBe(true);
  });
  it('dọn cửa hàng chỉ xóa cài riêng của cửa hàng', async () => {
    const a = await operator(http);
    await put(a,user(),true).expect(200);
    await put(a,shop(),false).expect(200);
    await adminSql("UPDATE merchants SET status='deleted',deleted_at=now() WHERE id=$1",[s.merchantId]);
    await adminSql('SELECT purge_shop_data($1)',[s.merchantId]);
    expect((await adminSql('SELECT user_id FROM feature_grants')).rows).toEqual([{user_id:s.userId}]);
  });
  it('xóa được member trống có cài riêng cho cả hai đích', async () => {
    const a = await operator(http);
    await put(a,user(),true).expect(200);
    await put(a,shop(),false).expect(200);
    await http.post('/v1/platform/users/'+s.userId+'/delete').set(a.h).send({email:s.email,password:a.password,otp:a.codes.shift(),reason}).expect(200);
    expect((await adminSql('SELECT * FROM feature_grants')).rows).toHaveLength(0);
  });
  it('tắt nhập sản phẩm và tải khách vẫn xem được danh sách, xuất sản phẩm', async () => {
    await disableFeature(s,'product_csv');
    await disableFeature(s,'customers_export');
    for (const r of [http.post('/v1/manage/products/import'),http.get('/v1/manage/customers/export')])
      expect((await r.set(s.h).expect(403)).body.code).toBe('FEATURE_DISABLED');
    for (const path of ['customers','products/export','content/product']) await http.get('/v1/manage/'+path).set(s.h).expect(200);
  });
  it('chỉ chặn bật theo dõi tồn khi thêm sản phẩm mới', async () => {
    const create = (track:boolean) => http.post('/v1/manage/content/product').set(s.h).send({title:'Áo',data:{price:10000},
      ...(track ? {stock:{track:true,levels:[{variantId:null,quantity:2,seen:null}]}} : {})});
    const old = (await create(true).expect(201)).body;
    await disableFeature(s,'stock');
    expect((await create(true).expect(403)).body.code).toBe('FEATURE_DISABLED');
    const plain = (await create(false).expect(201)).body;
    const track = {track:true,levels:[{variantId:null,quantity:5,seen:null}]};
    for (const r of [http.put('/v1/manage/products/'+plain.id+'/stock').send(track),
                     http.put('/v1/manage/content/product/'+plain.id).send({title:'Áo',data:{price:10000},stock:track})])
      expect((await r.set(s.h).expect(403)).body).toMatchObject({code:'FEATURE_DISABLED',message:expect.stringContaining('cửa hàng của bạn')});
    await http.put('/v1/manage/content/product/'+plain.id).set(s.h).send({title:'Áo mới',data:{price:10000}}).expect(200);
    await http.get('/v1/manage/content/product').set(s.h).expect(200);
    await http.put('/v1/manage/products/'+old.id+'/stock').set(s.h).send({track:true,levels:[{variantId:null,quantity:3,seen:2}]}).expect(200);
  });
  it('S588: chỉ báo còn việc dở khi tính năng tắt, và không lẫn cửa hàng khác', async () => {
    const b = await registerShop(http, 'Shop khác');
    await adminSql(`INSERT INTO dossiers (id, merchant_id, receipt_code, applicant_name, phone_last4, procedure_name, received_on, status)
      VALUES (gen_random_uuid(), $1, 'HS-1', 'Khách', '0000', 'Giấy tờ', CURRENT_DATE, 'processing')`, [s.merchantId]);
    expect((await summary()).pending).toEqual([]);
    await disableFeature(s, 'dossiers');
    expect((await summary(b)).lockReasons).toEqual(paidLocks);
    await disableFeature(b, 'dossiers');
    await disableFeature(b, 'feedback');
    expect((await summary()).lockReasons).toEqual({ ...paidLocks, dossiers: 'admin' });
    expect((await summary(b)).lockReasons).toEqual({ ...paidLocks, dossiers: 'admin', feedback: 'admin' });
    expect((await summary()).pending).toEqual(['dossiers']);
    expect((await summary(b)).pending).toEqual([]);
    await adminSql(`UPDATE dossiers SET status = 'returned' WHERE merchant_id = $1`, [s.merchantId]);
    expect((await summary()).pending).toEqual([]);
  });
});
