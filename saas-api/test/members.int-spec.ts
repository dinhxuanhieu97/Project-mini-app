import { enableFeature } from './feature-fixture';
import request from 'supertest';
import { Client } from 'pg';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { TEST_DB_ADMIN_URL, TestClock, addMember, appRoleClient, createTestApp, registerShop, resetDb, type Shop } from './helpers';

/** T5 (S14): mời và quản lý thành viên shop. */
describe('Thành viên cửa hàng', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();

  beforeAll(async () => {
    app = await createTestApp({ clock, mailer, platformSmtp: true });
    http = request(app.getHttpServer());
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
    mailer.failWith = null;
    clock.advance(2 * 3600_000);
  });

  const auth = (s: Shop) => ({ authorization: s.h.authorization });
  const as = (s: Shop, shop: Shop) => ({ ...auth(s), 'x-merchant-id': shop.merchantId });
  const inviteToken = () => {
    const m = mailer.sent.at(-1)!.message.text.match(/http:\/\/portal\.test\/invite\?token=([A-Za-z0-9_-]+)/);
    if (!m) throw new Error('không thấy liên kết mời');
    return m[1]!;
  };
  const invite = (by: Shop, shop: Shop, email: string, role: string) => http.post('/v1/manage/members/invites').set(as(by, shop)).send({ email, role });

  it('mời → người đã có tài khoản xem lời mời, nhận lời mời, vào shop đúng vai trò', async () => {
    const owner = await enableFeature(await registerShop(http, 'Luna Spa'), 'members');
    const lan = await registerShop(http, 'Shop của Lan', 'lan@example.com');
    const r = await invite(owner, owner, 'LAN@example.com', 'ADMIN').expect(201);
    expect(r.body.email).toBe('lan@example.com');
    const mail = mailer.sent.at(-1)!.message;
    expect(mail.subject).toContain('Luna Spa');
    expect(mail.text).toContain('Quản lý');

    const token = inviteToken();
    const p = await http.post('/v1/auth/invites/preview').send({ token }).expect(200);
    expect(p.body).toEqual({ shopName: 'Luna Spa', email: 'lan@example.com', role: 'ADMIN', hasAccount: true });

    const acc = await http.post('/v1/auth/invites/accept').set(auth(lan)).send({ token }).expect(200);
    expect(acc.body).toMatchObject({ id: owner.merchantId, name: 'Luna Spa', role: 'ADMIN' });
    await http.get('/v1/manage/profile').set(as(lan, owner)).expect(200);
    // Dùng lại liên kết: không còn hiệu lực.
    expect((await http.post('/v1/auth/invites/accept').set(auth(lan)).send({ token }).expect(400)).body.code).toBe('INVALID_TOKEN');

    const list = (await http.get('/v1/manage/members').set(owner.h).expect(200)).body;
    expect(list.members.map((m: { email: string; role: string }) => [m.email, m.role])).toEqual([
      [owner.email, 'OWNER'],
      ['lan@example.com', 'ADMIN'],
    ]);
    expect(list.invites).toEqual([]);
  });

  it('đăng ký kèm lời mời: không tạo shop mới, email coi như đã xác minh', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    await invite(owner, owner, 'moi@example.com', 'STAFF').expect(201);
    const token = inviteToken();
    expect((await http.post('/v1/auth/invites/preview').send({ token }).expect(200)).body.hasAccount).toBe(false);

    const wrong = await http.post('/v1/auth/register').send({ email: 'khac@example.com', password: 'mat-khau-du-dai-1', name: 'Khác', inviteToken: token }).expect(403);
    expect(wrong.body.code).toBe('INVITE_EMAIL_MISMATCH');

    const r = await http.post('/v1/auth/register').send({ email: 'moi@example.com', password: 'mat-khau-du-dai-1', name: 'Nhân viên mới', inviteToken: token }).expect(201);
    expect(r.body.merchants).toEqual([expect.objectContaining({ id: owner.merchantId, role: 'STAFF' })]);
    const me = (await http.get('/v1/auth/me').set({ authorization: `Bearer ${r.body.accessToken}` }).expect(200)).body;
    expect(me.user.emailVerified).toBe(true);
    expect(me.merchants).toHaveLength(1);
  });

  it('nhận lời mời bằng tài khoản khác email → từ chối', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    const other = await registerShop(http, 'Shop khác', 'nguoi-khac@example.com');
    await invite(owner, owner, 'dung-nguoi@example.com', 'STAFF').expect(201);
    const r = await http.post('/v1/auth/invites/accept').set(auth(other)).send({ token: inviteToken() }).expect(403);
    expect(r.body.code).toBe('INVITE_EMAIL_MISMATCH');
  });

  it('lời mời hết hạn sau 7 ngày; thu hồi; mời lại thì liên kết cũ hết hiệu lực', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    const b = await registerShop(http, 'B', 'b@example.com');
    await invite(owner, owner, 'b@example.com', 'STAFF').expect(201);
    const first = inviteToken();
    await invite(owner, owner, 'b@example.com', 'STAFF').expect(201);
    const second = inviteToken();
    await http.post('/v1/auth/invites/preview').send({ token: first }).expect(400);
    await http.post('/v1/auth/invites/preview').send({ token: second }).expect(200);

    const pending = (await http.get('/v1/manage/members').set(owner.h).expect(200)).body.invites;
    expect(pending).toHaveLength(1);
    await http.delete(`/v1/manage/members/invites/${pending[0].id}`).set(owner.h).expect(200);
    await http.post('/v1/auth/invites/accept').set(auth(b)).send({ token: second }).expect(400);

    await invite(owner, owner, 'b@example.com', 'STAFF').expect(201);
    const third = inviteToken();
    clock.advance(7 * 86400_000 - 60_000);
    await http.post('/v1/auth/invites/preview').send({ token: third }).expect(200);
    clock.advance(61_000);
    // Hết hạn (access token cũng đã hết, nên kiểm bằng preview không cần đăng nhập).
    expect((await http.post('/v1/auth/invites/preview').send({ token: third }).expect(400)).body.code).toBe('INVALID_TOKEN');
  });

  it('không mời người đã là thành viên; SMTP lỗi thì hủy lời mời', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    expect((await invite(owner, owner, owner.email, 'STAFF').expect(409)).body.code).toBe('ALREADY_MEMBER');
    mailer.failWith = 'smtp down';
    expect((await invite(owner, owner, 'x@example.com', 'STAFF').expect(502)).body.code).toBe('MAIL_FAILED');
    expect((await http.get('/v1/manage/members').set(owner.h).expect(200)).body.invites).toEqual([]);
  });

  it('quyền: ADMIN chỉ mời STAFF, không đổi vai trò; STAFF không xem danh sách', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    const admin = await registerShop(http, 'A');
    const staff = await registerShop(http, 'S');
    await addMember(owner.merchantId, admin.userId, 'ADMIN');
    await addMember(owner.merchantId, staff.userId, 'STAFF');

    await invite(admin, owner, 'nv@example.com', 'STAFF').expect(201);
    await invite(admin, owner, 'ql@example.com', 'ADMIN').expect(403);
    await http.put(`/v1/manage/members/${staff.userId}`).set(as(admin, owner)).send({ role: 'ADMIN' }).expect(403);
    await http.get('/v1/manage/members').set(as(staff, owner)).expect(403);
    await invite(staff, owner, 'y@example.com', 'STAFF').expect(403);
    // ADMIN gỡ được STAFF nhưng không gỡ được OWNER.
    await http.delete(`/v1/manage/members/${owner.userId}`).set(as(admin, owner)).expect(403);
    await http.delete(`/v1/manage/members/${staff.userId}`).set(as(admin, owner)).expect(200);
    await http.get('/v1/manage/profile').set(as(staff, owner)).expect(403);
  });

  it('S220: ADMIN mời STAFF không thu hồi được lời mời OWNER hoặc ADMIN đang chờ cùng email', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    const admin = await registerShop(http, 'A');
    await addMember(owner.merchantId, admin.userId, 'ADMIN');
    await invite(owner, owner, 'ql@example.com', 'ADMIN').expect(201);
    await invite(owner, owner, 'cc@example.com', 'OWNER').expect(201);
    await invite(admin, owner, 'ql@example.com', 'STAFF').expect(403);
    await invite(admin, owner, 'cc@example.com', 'STAFF').expect(403);
    const pending = (await http.get('/v1/manage/members').set(owner.h).expect(200)).body.invites;
    expect(pending.map((i: { email: string; role: string }) => [i.email, i.role]).sort()).toEqual([
      ['cc@example.com', 'OWNER'],
      ['ql@example.com', 'ADMIN'],
    ]);

    // Lời mời STAFF cũ thì ADMIN mời lại được; OWNER mời lại thay mọi loại.
    await invite(owner, owner, 'nv@example.com', 'STAFF').expect(201);
    await invite(admin, owner, 'nv@example.com', 'STAFF').expect(201);
    await invite(owner, owner, 'ql@example.com', 'STAFF').expect(201);
    const after = (await http.get('/v1/manage/members').set(owner.h).expect(200)).body.invites;
    expect(after.map((i: { email: string; role: string }) => [i.email, i.role]).sort()).toEqual([
      ['cc@example.com', 'OWNER'],
      ['nv@example.com', 'STAFF'],
      ['ql@example.com', 'STAFF'],
    ]);
  });

  it('S222: lời mời OWNER hoặc ADMIN đã hết hạn không chặn ADMIN mời STAFF cùng email', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    const admin = await registerShop(http, 'A');
    await addMember(owner.merchantId, admin.userId, 'ADMIN');
    const expired: string[] = [];
    for (const role of ['OWNER', 'ADMIN']) {
      await invite(owner, owner, `${role.toLowerCase()}@example.com`, role).expect(201);
      expired.push(inviteToken());
    }
    const login = async (s: Shop) => {
      const r = await http.post('/v1/auth/login').send({ email: s.email, password: s.password }).expect(200);
      return { ...s, h: { ...s.h, authorization: `Bearer ${r.body.accessToken}` } };
    };

    // Còn hạn thì vẫn chặn, đến tận phút cuối.
    clock.advance(7 * 86400_000 - 60_000);
    const before = await login(admin);
    for (const email of ['owner@example.com', 'admin@example.com']) await invite(before, owner, email, 'STAFF').expect(403);

    clock.advance(61_000);
    for (const email of ['owner@example.com', 'admin@example.com']) await invite(before, owner, email, 'STAFF').expect(201);
    for (const token of expired) await http.post('/v1/auth/invites/preview').send({ token }).expect(400);
    const pending = (await http.get('/v1/manage/members').set(as(before, owner)).expect(200)).body.invites;
    expect(pending.map((i: { email: string; role: string }) => [i.email, i.role]).sort()).toEqual([
      ['admin@example.com', 'STAFF'],
      ['owner@example.com', 'STAFF'],
    ]);
  });

  it('OWNER cuối cùng không bị gỡ, không bị hạ vai trò; còn OWNER khác thì được', async () => {
    const owner = await registerShop(http);
    const second = await registerShop(http, 'Khác');
    expect((await http.put(`/v1/manage/members/${owner.userId}`).set(owner.h).send({ role: 'ADMIN' }).expect(409)).body.code).toBe('LAST_OWNER');
    expect((await http.delete(`/v1/manage/members/${owner.userId}`).set(owner.h).expect(409)).body.code).toBe('LAST_OWNER');

    await addMember(owner.merchantId, second.userId, 'STAFF');
    await http.put(`/v1/manage/members/${second.userId}`).set(owner.h).send({ role: 'OWNER' }).expect(200);
    await http.put(`/v1/manage/members/${owner.userId}`).set(owner.h).send({ role: 'ADMIN' }).expect(200);
    // owner giờ là ADMIN: không gỡ được OWNER còn lại, nhưng tự rời được.
    await http.delete(`/v1/manage/members/${second.userId}`).set(owner.h).expect(403);
    await http.delete(`/v1/manage/members/${owner.userId}`).set(owner.h).expect(200);
    const left = (await http.get('/v1/manage/members').set(as(second, owner)).expect(200)).body.members;
    expect(left.map((m: { role: string }) => m.role)).toEqual(['OWNER']);
  });

  it('hai yêu cầu hạ vai trò OWNER song song: luôn còn ít nhất một OWNER', async () => {
    const a = await registerShop(http);
    const b = await registerShop(http, 'B');
    await addMember(a.merchantId, b.userId, 'OWNER');
    await Promise.all([
      http.put(`/v1/manage/members/${a.userId}`).set(a.h).send({ role: 'STAFF' }),
      http.put(`/v1/manage/members/${b.userId}`).set(as(b, a)).send({ role: 'STAFF' }),
    ]);
    const c = await appRoleClient();
    try {
      await c.query('BEGIN');
      await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [a.merchantId]);
      const owners = await c.query(`SELECT 1 FROM merchant_members WHERE merchant_id = $1 AND role = 'OWNER'`, [a.merchantId]);
      expect(owners.rowCount).toBe(1);
      await c.query('ROLLBACK');
    } finally {
      await c.end();
    }
  });

  it('nhật ký thành viên ghi mời, nhận, đổi vai trò, gỡ', async () => {
    const owner = await enableFeature(await registerShop(http), 'members');
    const lan = await registerShop(http, 'L', 'lan2@example.com');
    await invite(owner, owner, 'lan2@example.com', 'STAFF').expect(201);
    await http.post('/v1/auth/invites/accept').set(auth(lan)).send({ token: inviteToken() }).expect(200);
    await http.put(`/v1/manage/members/${lan.userId}`).set(owner.h).send({ role: 'ADMIN' }).expect(200);
    await http.delete(`/v1/manage/members/${lan.userId}`).set(owner.h).expect(200);
    const ev = (await http.get('/v1/manage/members/events').set(owner.h).expect(200)).body.map((e: { action: string }) => e.action);
    expect(ev).toEqual(['member_removed', 'member_role_changed', 'invite_accepted', 'member_invited']);
  });

  describe('S221: quyền của người thao tác đọc sau khi khóa thành viên', () => {
    let gate: Client;
    beforeEach(async () => {
      gate = new Client({ connectionString: TEST_DB_ADMIN_URL });
      await gate.connect();
      await gate.query('BEGIN');
    });
    afterEach(async () => {
      await gate.query('ROLLBACK').catch(() => undefined);
      await gate.end();
    });
    /** Chờ đến khi có đúng `n` kết nối đang đợi khóa trong DB test. */
    async function waiting(n: number) {
      for (let i = 0; i < 400; i++) {
        const r = await gate.query("SELECT count(DISTINCT pid)::int AS n FROM pg_locks WHERE NOT granted AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())");
        if (r.rows[0].n === n) return;
        await new Promise((done) => setTimeout(done, 10));
      }
      throw new Error(`Không thấy ${n} kết nối đợi khóa`);
    }
    const roleOf = async (merchantId: string, userId: string) => {
      const r = await gate.query('SELECT role FROM merchant_members WHERE merchant_id = $1 AND user_id = $2', [merchantId, userId]);
      return r.rows[0]?.role as string | undefined;
    };

    it('ADMIN bị hạ xuống STAFF khi đang gỡ STAFF: yêu cầu bị từ chối, STAFF còn nguyên', async () => {
      const owner = await registerShop(http);
      const admin = await registerShop(http, 'A');
      const staff = await registerShop(http, 'S');
      await addMember(owner.merchantId, admin.userId, 'ADMIN');
      await addMember(owner.merchantId, staff.userId, 'STAFF');
      // Giao dịch giữ khóa hạ ADMIN xuống STAFF; yêu cầu vẫn thấy ADMIN đã commit nên qua được kiểm đầu vào.
      await gate.query('UPDATE merchant_members SET role = $3 WHERE merchant_id = $1 AND user_id = $2', [owner.merchantId, admin.userId, 'STAFF']);
      const req = http.delete(`/v1/manage/members/${staff.userId}`).set(as(admin, owner)).then((r) => r);
      await waiting(1);
      await gate.query('COMMIT');
      expect((await req).status).toBe(403);
      expect(await roleOf(owner.merchantId, staff.userId)).toBe('STAFF');
    });

    it('OWNER bị hạ xuống ADMIN khi đang đổi vai trò: yêu cầu bị từ chối, thành viên không đổi', async () => {
      const owner = await registerShop(http);
      const other = await registerShop(http, 'B');
      await addMember(owner.merchantId, other.userId, 'STAFF');
      await gate.query('UPDATE merchant_members SET role = $3 WHERE merchant_id = $1 AND user_id = $2', [owner.merchantId, owner.userId, 'ADMIN']);
      const req = http.put(`/v1/manage/members/${other.userId}`).set(owner.h).send({ role: 'ADMIN' }).then((r) => r);
      await waiting(1);
      await gate.query('COMMIT');
      expect((await req).status).toBe(403);
      expect(await roleOf(owner.merchantId, other.userId)).toBe('STAFF');
    });

    it('người thao tác bị gỡ khỏi shop khi đang gỡ người khác: yêu cầu bị từ chối', async () => {
      const owner = await registerShop(http);
      const admin = await registerShop(http, 'A');
      const staff = await registerShop(http, 'S');
      await addMember(owner.merchantId, admin.userId, 'ADMIN');
      await addMember(owner.merchantId, staff.userId, 'STAFF');
      await gate.query('DELETE FROM merchant_members WHERE merchant_id = $1 AND user_id = $2', [owner.merchantId, admin.userId]);
      const req = http.delete(`/v1/manage/members/${staff.userId}`).set(as(admin, owner)).then((r) => r);
      await waiting(1);
      await gate.query('COMMIT');
      expect((await req).status).toBe(403);
      expect(await roleOf(owner.merchantId, staff.userId)).toBe('STAFF');
    });
  });

  describe('chéo tenant', () => {
    it('shop A không xem, mời, đổi, gỡ, thu hồi được thành viên và lời mời của shop B', async () => {
      const a = await registerShop(http, 'A');
      const b = await enableFeature(await registerShop(http, 'B'), 'members');
      const bStaff = await registerShop(http, 'BS');
      await addMember(b.merchantId, bStaff.userId, 'STAFF');
      await invite(b, b, 'cho-b@example.com', 'STAFF').expect(201);
      const bInvite = (await http.get('/v1/manage/members').set(b.h).expect(200)).body.invites[0].id;

      // Chủ shop A gửi header shop B: không phải thành viên.
      await http.get('/v1/manage/members').set(as(a, b)).expect(403);
      await invite(a, b, 'z@example.com', 'STAFF').expect(403);
      // Ở shop A, id của thành viên / lời mời shop B: không tìm thấy, dữ liệu B không đổi.
      await http.put(`/v1/manage/members/${bStaff.userId}`).set(a.h).send({ role: 'OWNER' }).expect(404);
      await http.delete(`/v1/manage/members/${bStaff.userId}`).set(a.h).expect(404);
      await http.delete(`/v1/manage/members/invites/${bInvite}`).set(a.h).expect(404);
      const bList = (await http.get('/v1/manage/members').set(b.h).expect(200)).body;
      expect(bList.members).toHaveLength(2);
      expect(bList.invites).toHaveLength(1);
      expect((await http.get('/v1/manage/members/events').set(a.h).expect(200)).body).toEqual([]);
    });

    it('RLS: role ứng dụng trong ngữ cảnh shop A không đọc được lời mời, nhật ký của shop B', async () => {
      const a = await registerShop(http, 'A');
      const b = await enableFeature(await registerShop(http, 'B'), 'members');
      await invite(b, b, 'cho-b@example.com', 'STAFF').expect(201);
      const c = await appRoleClient();
      try {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('app.merchant_id', $1, true)`, [a.merchantId]);
        expect((await c.query('SELECT * FROM merchant_invites')).rowCount).toBe(0);
        expect((await c.query('SELECT * FROM security_events')).rowCount).toBe(0);
        await expect(
          c.query(`INSERT INTO merchant_invites (id, merchant_id, email, role, token_hash, expires_at) VALUES (gen_random_uuid(), $1, 'x@y.z', 'OWNER', 'h', now())`, [b.merchantId]),
        ).rejects.toThrow(/row-level security/);
        await c.query('ROLLBACK');
      } finally {
        await c.end();
      }
    });
  });
});
