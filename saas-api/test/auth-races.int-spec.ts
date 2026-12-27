import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import { AccountService } from '../src/auth/account.service';
import { CapturingMailSender } from '../src/alerts/mail-sender';
import { totpNow } from '../src/auth/totp';
import { TEST_DB_ADMIN_URL, TestClock, createTestApp, registerShop, resetDb, type Shop } from './helpers';

const NEW_PW = 'mat-khau-moi-rat-dai-2';
const GATE = 212_213;

/**
 * S211–S213: yêu cầu chạy xen nhau quanh đặt lại mật khẩu và 2FA.
 * Không dựa vào may rủi thời gian: giữ khóa trong DB để dừng một yêu cầu đúng chỗ, chạy yêu cầu kia, rồi mới thả.
 */
describe('Đăng nhập, phiên và liên kết khi chạy đồng thời', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let db: Client;
  const clock = new TestClock();
  const mailer = new CapturingMailSender();

  beforeAll(async () => {
    app = await createTestApp({ clock, mailer, platformSmtp: true });
    http = request(app.getHttpServer());
    db = new Client({ connectionString: TEST_DB_ADMIN_URL });
    await db.connect();
    await db.query(`CREATE OR REPLACE FUNCTION test_gate() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock_shared(${GATE}); RETURN NULL; END $$`);
  });
  afterEach(async () => {
    await db.query('ROLLBACK');
    await db.query('SELECT pg_advisory_unlock_all()');
    await db.query('DROP TRIGGER IF EXISTS test_gate ON auth_sessions');
    await db.query('DROP TRIGGER IF EXISTS test_gate ON account_tokens');
  });
  afterAll(async () => {
    await db.query('DROP FUNCTION IF EXISTS test_gate() CASCADE');
    await db.end();
    await app.close();
  });
  beforeEach(async () => {
    await resetDb();
    mailer.sent.length = 0;
  });

  const bearer = (s: Shop) => ({ authorization: s.h.authorization });
  /** supertest chỉ gửi khi có người chờ: gọi then ngay để yêu cầu chạy nền. */
  const start = (r: request.Test) => r.then((x) => x);

  /** Chờ tới khi có đúng n yêu cầu của API đang đứng đợi khóa. */
  async function blocked(n: number) {
    for (let i = 0; i < 200; i++) {
      const r = await db.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND usename = 'saas_app' AND wait_event_type = 'Lock'`,
      );
      if (r.rows[0].n === n) return;
      await new Promise((ok) => setTimeout(ok, 25));
    }
    throw new Error(`không thấy ${n} yêu cầu đang đợi khóa`);
  }

  /** Dừng mọi yêu cầu ngay sau khi nó thêm dòng vào bảng (chưa COMMIT), tới khi gọi openGate. */
  async function closeGate(table: 'auth_sessions' | 'account_tokens') {
    await db.query(`CREATE TRIGGER test_gate AFTER INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION test_gate()`);
    await db.query('SELECT pg_advisory_lock($1)', [GATE]);
  }
  const openGate = () => db.query('SELECT pg_advisory_unlock($1)', [GATE]);

  const activeSessions = async (userId: string) =>
    (await db.query('SELECT count(*)::int AS n FROM auth_sessions WHERE user_id = $1 AND revoked_at IS NULL', [userId])).rows[0].n as number;

  async function resetToken(email: string) {
    await http.post('/v1/auth/password/forgot').send({ email }).expect(202);
    await app.get(AccountService).idle();
    return mailer.sent.at(-1)!.message.text.match(/reset-password\?token=([\w-]+)/)![1]!;
  }

  it('S212: đăng nhập bằng mật khẩu cũ không tạo được phiên sau khi mật khẩu vừa đổi', async () => {
    const s = await registerShop(http);
    await db.query('BEGIN');
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [s.userId]);
    const login = start(http.post('/v1/auth/login').send({ email: s.email, password: s.password }));
    await blocked(1);
    await db.query(`UPDATE users SET password_hash = 'da-doi' WHERE id = $1`, [s.userId]);
    await db.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1', [s.userId]);
    await db.query('COMMIT');
    const r = await login;
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('INVALID_CREDENTIALS');
    expect(await activeSessions(s.userId)).toBe(0);
  });

  it('S212: đăng nhập thiếu mã không tạo được phiên sau khi 2FA vừa bật', async () => {
    const s = await registerShop(http);
    await db.query('BEGIN');
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [s.userId]);
    const login = start(http.post('/v1/auth/login').send({ email: s.email, password: s.password }));
    await blocked(1);
    await db.query(`UPDATE users SET totp_secret_enc = 'x', totp_enabled_at = now() WHERE id = $1`, [s.userId]);
    await db.query('COMMIT');
    const r = await login;
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('OTP_REQUIRED');
  });

  it('S212: đăng nhập đúng mật khẩu không gỡ được khóa vừa đặt', async () => {
    const s = await registerShop(http);
    await db.query('BEGIN');
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [s.userId]);
    const login = start(http.post('/v1/auth/login').send({ email: s.email, password: s.password }));
    await blocked(1);
    await db.query(`UPDATE users SET locked_until = now() + interval '1 day' WHERE id = $1`, [s.userId]);
    await db.query('COMMIT');
    expect((await login).status).toBe(401);
    expect((await db.query('SELECT locked_until FROM users WHERE id = $1', [s.userId])).rows[0].locked_until).not.toBeNull();
  });

  it('S212: làm mới phiên đang dở không để lại phiên sống sau khi đặt lại mật khẩu', async () => {
    const s = await registerShop(http);
    const token = await resetToken(s.email);
    await closeGate('auth_sessions');
    const refresh = start(http.post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }));
    await blocked(1);
    const reset = start(http.post('/v1/auth/password/reset').send({ token, password: NEW_PW }));
    await blocked(2);
    await openGate();
    expect((await refresh).status).toBe(200);
    expect((await reset).status).toBe(200);
    expect(await activeSessions(s.userId)).toBe(0);
  });

  it('S212: làm mới phiên khác đang dở không sống sót khi bật 2FA', async () => {
    const s = await registerShop(http);
    const other = (await http.post('/v1/auth/login').send({ email: s.email, password: s.password }).expect(200)).body;
    const { secret } = (await http.post('/v1/auth/2fa/setup').set(bearer(s)).expect(200)).body;
    await closeGate('auth_sessions');
    const refresh = start(http.post('/v1/auth/refresh').send({ refreshToken: other.refreshToken }));
    await blocked(1);
    const enable = start(http.post('/v1/auth/2fa/enable').set(bearer(s)).send({ password: s.password, code: totpNow(secret, Math.floor(clock.now().getTime() / 1000)) }));
    await blocked(2);
    await openGate();
    await refresh;
    expect((await enable).status).toBe(200);
    expect(await activeSessions(s.userId)).toBe(1); // chỉ còn phiên đang bật
  });

  it('S211: yêu cầu bật 2FA đang dở bị từ chối khi phiên vừa bị thu hồi', async () => {
    const s = await registerShop(http);
    const { secret } = (await http.post('/v1/auth/2fa/setup').set(bearer(s)).expect(200)).body;
    await db.query('BEGIN');
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [s.userId]);
    const enable = start(http.post('/v1/auth/2fa/enable').set(bearer(s)).send({ password: s.password, code: totpNow(secret, Math.floor(clock.now().getTime() / 1000)) }));
    await blocked(1);
    await db.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1', [s.userId]);
    await db.query('COMMIT');
    const r = await enable;
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('INVALID_SESSION');
    expect((await db.query('SELECT totp_enabled_at FROM users WHERE id = $1', [s.userId])).rows[0].totp_enabled_at).toBeNull();
  });

  it('S213: hai yêu cầu quên mật khẩu cùng lúc chỉ để lại một liên kết dùng được', async () => {
    const s = await registerShop(http);
    await closeGate('account_tokens');
    const a = start(http.post('/v1/auth/password/forgot').send({ email: s.email }));
    await blocked(1);
    const b = start(http.post('/v1/auth/password/forgot').send({ email: s.email }));
    await blocked(2);
    await openGate();
    expect([(await a).status, (await b).status]).toEqual([202, 202]);
    await app.get(AccountService).idle();
    const live = await db.query(`SELECT 1 FROM account_tokens WHERE user_id = $1 AND kind = 'reset_password' AND used_at IS NULL`, [s.userId]);
    expect(live.rowCount).toBe(1);
  });

  it('S213: yêu cầu liên kết mới đang dở không để lại liên kết sống sau khi đặt lại mật khẩu xong', async () => {
    const s = await registerShop(http);
    const token = await resetToken(s.email);
    await closeGate('account_tokens');
    const forgot = start(http.post('/v1/auth/password/forgot').send({ email: s.email }));
    await blocked(1);
    const reset = start(http.post('/v1/auth/password/reset').send({ token, password: NEW_PW }));
    await blocked(2);
    await openGate();
    await forgot;
    await app.get(AccountService).idle();
    // Yêu cầu liên kết mới đến trước nên liên kết cũ hết hiệu lực: chỉ liên kết mới nhất dùng được.
    expect((await reset).status).toBe(400);
    const live = await db.query(`SELECT 1 FROM account_tokens WHERE user_id = $1 AND kind = 'reset_password' AND used_at IS NULL`, [s.userId]);
    expect(live.rowCount).toBe(1);
  });
});
