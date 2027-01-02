import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { TemplateSlug } from '@saas/schema';
import { z } from 'zod';
import { ApiError, badRequest, passwordNotSet } from '../common/errors';
import { UserLocale } from '../common/mail-text';
import type { IpLimiter } from '../common/ip-limiter';
import { DbService } from '../db/db.service';
import { ShopsService } from '../templates/shops.service';
import { shopQuota } from '../templates/shop-quota';
import { AUTH_OPTIONS, RATE_LIMITS } from '../tokens';
import { limiter, tooManyRequests, type RateLimits } from '../common/rate-limits';
import { MembersService } from '../members/members.service';
import { AccountService } from './account.service';
import { OtpInput, TwoFactorService } from './two-factor.service';
import { signJwt, verifyJwt } from './jwt';
import { PASSWORD_RULE, dummyHash, hashPassword, verifyPassword } from './password';
import { lockUser } from './user-lock';

export interface AuthOptions {
  jwtSecret: string;
  accessTtlSeconds: number;
  /** Hạn phiên khi người dùng chọn "Ghi nhớ tài khoản"; tính lại mỗi lần làm mới token. */
  refreshTtlSeconds: number;
  /** Hạn phiên khi không ghi nhớ. Cookie cũng mất khi đóng trình duyệt. */
  shortSessionTtlSeconds: number;
  maxFailedLogins: number;
  lockMinutes: number;
  now?: () => Date;
}

export type Role = 'OWNER' | 'ADMIN' | 'STAFF';

const Email = z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254));
const Password = z.string().min(PASSWORD_RULE.min, `Mật khẩu tối thiểu ${PASSWORD_RULE.min} ký tự`).max(PASSWORD_RULE.max);
const RegisterBody = z
  .object({
    email: Email,
    password: Password,
    name: z.string().trim().min(1).max(120),
    shopName: z.string().trim().min(1).max(120).optional(),
    /** Tạo cửa hàng đầu tiên từ mẫu trong Kho mẫu. */
    templateSlug: TemplateSlug.optional(),
    /** Đăng ký từ lời mời: vào shop được mời, không tạo shop mới. */
    inviteToken: z.string().min(1).max(100).optional(),
  })
  .strict()
  .refine((b) => !!b.inviteToken !== !!b.shopName, { message: 'Nhập tên cửa hàng', path: ['shopName'] });
const LoginBody = z
  .object({
    email: Email,
    password: z.string().min(1).max(PASSWORD_RULE.max),
    /** Mã 2FA hoặc mã dự phòng; chỉ cần khi tài khoản đã bật 2FA. Chuỗi rỗng = chưa nhập. */
    otp: z.union([z.literal(''), OtpInput]).optional(),
    /** "Ghi nhớ tài khoản". Không gửi = có ghi nhớ. */
    remember: z.boolean().optional(),
  })
  .strict();
const AdminLoginBody = LoginBody.omit({ remember: true });
type AdminTransaction = <T>(userId: string, fn: (c: PoolClient) => Promise<T>) => Promise<T>;
const LocaleBody = z.object({ locale: UserLocale }).strict();
const RefreshBody = z.object({ refreshToken: z.string().min(10).max(200) }).strict();

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) {
    throw badRequest(
      'Dữ liệu không hợp lệ',
      r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
    );
  }
  return r.data;
}

const invalidCredentials = () =>
  new ApiError(
    HttpStatus.UNAUTHORIZED,
    'INVALID_CREDENTIALS',
    'Email hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa do nhập sai nhiều lần',
  );
const otpRequired = () => new ApiError(HttpStatus.UNAUTHORIZED, 'OTP_REQUIRED', 'Nhập mã 6 số trong ứng dụng xác thực (hoặc một mã dự phòng)');
const invalidSession = () => new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_SESSION', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');

const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DbService,
    private readonly shops: ShopsService,
    @Inject(AUTH_OPTIONS) private readonly opts: AuthOptions,
    @Inject(RATE_LIMITS) limits: RateLimits,
    private readonly account: AccountService,
    private readonly twoFactor: TwoFactorService,
    private readonly members: MembersService,
  ) {
    this.loginIp = limiter(limits.loginPerIp, 15 * 60, limits);
    this.loginFails = limiter(limits.loginFailsPerIpEmail, 15 * 60, limits, () =>
      tooManyRequests('Bạn đã nhập sai nhiều lần. Thử lại sau 15 phút hoặc dùng "Quên mật khẩu".'),
    );
    this.registerIp = limiter(limits.registerPerIp, 3600, limits, () =>
      tooManyRequests('Đã tạo nhiều tài khoản từ mạng này. Vui lòng thử lại sau 1 giờ.'),
    );
  }

  private readonly loginIp: IpLimiter;
  private readonly loginFails: IpLimiter;
  private readonly registerIp: IpLimiter;

  private now(): Date {
    return this.opts.now?.() ?? new Date();
  }

  /** Giờ dùng để xét hạn phiên. */
  clock(): Date {
    return this.now();
  }

  /** Đăng ký: tạo tài khoản + shop đầu tiên (OWNER) + Mini App + bản nháp, trong một transaction. */
  async register(body: unknown, userAgent?: string, ip = 'unknown', locale: UserLocale = 'vi') {
    const b = parse(RegisterBody, body);
    this.registerIp.hit(ip);
    if (b.inviteToken) return this.registerFromInvite({ ...b, inviteToken: b.inviteToken }, userAgent, ip, locale);
    const passwordHash = await hashPassword(b.password);
    const userId = uuidv7();
    try {
      const result = await this.shops.inNewShop(userId, async (c, merchantId) => {
        await c.query('INSERT INTO users (id, email, name, password_hash, locale) VALUES ($1, $2, $3, $4, $5)', [
          userId,
          b.email,
          b.name,
          passwordHash,
          locale,
        ]);
        const shop = await this.shops.setUpInTx(c, userId, merchantId, b.shopName!, b.templateSlug);
        const tokens = await this.openSession(c, userId, true, userAgent);
        return { shop, tokens };
      });
      await this.account.afterRegister(userId, b.email);
      return {
        user: { id: userId, email: b.email, name: b.name, locale },
        merchants: [result.shop],
        ...result.tokens,
      };
    } catch (e) {
      if ((e as { code?: string; constraint?: string }).constraint === 'users_email_key') {
        throw new ApiError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email đã được đăng ký');
      }
      throw e;
    }
  }

  /** Đăng ký từ lời mời (T5): email phải trùng email được mời; coi như đã xác minh email. */
  private async registerFromInvite(b: { email: string; password: string; name: string; inviteToken: string }, userAgent: string | undefined, ip: string, locale: UserLocale) {
    const invite = await this.members.findInvite(b.inviteToken, ip);
    if (invite.email !== b.email) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'INVITE_EMAIL_MISMATCH', `Lời mời gửi tới ${invite.email}. Đăng ký bằng đúng email đó.`);
    }
    const passwordHash = await hashPassword(b.password);
    const userId = uuidv7();
    try {
      return await this.db.withContext({ merchantId: invite.merchant_id, userId }, async (c) => {
        await c.query('INSERT INTO users (id, email, name, password_hash, locale) VALUES ($1, $2, $3, $4, $5)', [userId, b.email, b.name, passwordHash, locale]);
        const shop = await this.members.acceptInTx(c, invite, userId, ip);
        const tokens = await this.openSession(c, userId, true, userAgent);
        return { user: { id: userId, email: b.email, name: b.name, locale }, merchants: [shop], ...tokens };
      });
    } catch (e) {
      if ((e as { constraint?: string }).constraint === 'users_email_key') {
        throw new ApiError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email đã có tài khoản. Đăng nhập rồi mở lại liên kết mời.');
      }
      throw e;
    }
  }

  /**
   * Đăng nhập. Chặn theo IP (mọi lần gọi) và theo cặp IP + email (lần sai): kẻ dò ở một nơi không khóa được chủ tài khoản ở nơi khác (S11).
   * Sai liên tiếp maxFailedLogins lần trên mọi IP thì khóa cả tài khoản lockMinutes phút; đặt lại mật khẩu thì mở khóa.
   * Thông báo lỗi giống nhau dù email có tài khoản hay không, và dù tài khoản có mật khẩu hay chỉ dùng Google/Facebook.
   * `onLogin` chạy trong cùng transaction cấp phiên, sau khi mọi bước kiểm đã đạt (nối tài khoản ngoài, S279).
   */
  async login(body: unknown, userAgent?: string, ip = 'unknown', onLogin?: (c: PoolClient, userId: string) => Promise<void>,
    adminTx?: AdminTransaction,
  ) {
    this.loginIp.hit(ip);
    const b: z.infer<typeof LoginBody> = parse(adminTx ? AdminLoginBody : LoginBody, body);
    const pair = `${ip}|${b.email}`;
    this.loginFails.check(pair);
    const found = await this.db.pool.query(
      `SELECT id, email, name, locale, password_hash, locked_until, totp_enabled_at,
              EXISTS (SELECT 1 FROM platform_admins WHERE user_id=users.id) AS staff,
              (SELECT require_2fa FROM platform_settings) AS require_2fa
       FROM users WHERE email = $1`,
      [b.email],
    );
    const user = found.rows[0];
    if (!user?.password_hash) {
      await verifyPassword(b.password, await dummyHash()); // giữ thời gian phản hồi giống nhau
      this.loginFails.count(pair);
      throw invalidCredentials();
    }
    const now = this.now();
    const ok = await verifyPassword(b.password, user.password_hash);
    if (user.locked_until && new Date(user.locked_until) > now) throw invalidCredentials();
    if (!ok || (adminTx && !user.staff)) {
      this.loginFails.count(pair);
      await this.countFailure(user.id, now);
      throw invalidCredentials();
    }
    if (adminTx && !user.totp_enabled_at && user.require_2fa !== false) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'STAFF_2FA_REQUIRED', 'Vào Cài đặt trên Portal và bật xác thực 2 lớp trước khi đăng nhập quản trị');
    }
    if (user.totp_enabled_at) {
      // Mật khẩu đúng nhưng chưa có mã: không tính là sai. Mã sai: tính như nhập sai mật khẩu (cùng bộ đếm, cùng khóa).
      if (!b.otp) throw otpRequired();
      await this.useOtp(user.id, b.otp, pair, ip);
    }
    const finish = async (c: PoolClient) => {
      // Mật khẩu, khóa và 2FA có thể vừa đổi trong lúc kiểm ở trên: kiểm lại dưới khóa rồi mới cấp phiên (S212).
      const fresh = await lockUser(c, user.id);
      if (!fresh || fresh.password_hash !== user.password_hash) throw invalidCredentials();
      if (fresh.locked_until && fresh.locked_until > now) throw invalidCredentials();
      if (fresh.totp_enabled_at && fresh.totp_enabled_at.getTime() !== user.totp_enabled_at?.getTime()) throw otpRequired();
      if (adminTx && !(await this.adminActive(c, user.id))) throw invalidCredentials();
      await c.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [user.id]);
      await onLogin?.(c, user.id);
      const deadline = adminTx ? new Date(this.now().getTime() + 8 * 3600_000) : null;
      const tokens = await this.openSession(c, user.id, adminTx ? false : b.remember ?? true, userAgent, undefined, deadline);
      return {
        user: { id: user.id, email: user.email, name: user.name, locale: user.locale as UserLocale },
        merchants: adminTx ? [] : await this.listMerchants(c, user.id),
        ...tokens,
      };
    };
    const result = adminTx ? await adminTx(user.id, finish) : await this.db.withContext({ userId: user.id }, finish);
    this.loginFails.clear(pair);
    return result;
  }

  private async useOtp(userId: string, otp: string, pair: string, ip: string): Promise<void> {
    if (await this.twoFactor.consume(userId, otp, ip)) return;
    this.loginFails.count(pair);
    await this.countFailure(userId, this.now());
    throw new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_OTP', 'Mã xác thực không đúng hoặc đã dùng. Chờ mã mới trong ứng dụng rồi nhập lại.');
  }

  /** Bước nhập mã 2FA sau khi Google/Facebook đã xác nhận danh tính: cùng bộ đếm và cùng khóa với đăng nhập bằng mật khẩu. */
  async checkOtp(userId: string, otp: string, ip: string): Promise<void> {
    this.loginIp.hit(ip);
    const u = (await this.db.pool.query('SELECT email, locked_until FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw invalidSession();
    const pair = `${ip}|${u.email}`;
    this.loginFails.check(pair);
    if (u.locked_until && new Date(u.locked_until) > this.now()) throw tooManyRequests('Tài khoản đang tạm khóa do nhập sai nhiều lần. Thử lại sau 15 phút.');
    await this.useOtp(userId, otp, pair, ip);
    this.loginFails.clear(pair);
  }

  /** Đăng ký bằng Google/Facebook dùng chung giới hạn với đăng ký thường. */
  hitRegister(ip: string): void {
    this.registerIp.hit(ip);
  }

  private countFailure(userId: string, now: Date) {
    return this.db.pool.query(
      `UPDATE users SET
         failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END,
         locked_until  = CASE WHEN failed_logins + 1 >= $2 THEN $3::timestamptz + make_interval(mins => $4) ELSE locked_until END
       WHERE id = $1`,
      [userId, this.opts.maxFailedLogins, now.toISOString(), this.opts.lockMinutes],
    );
  }

  /** Nhập lại mật khẩu trước thao tác nhạy cảm; sai nhiều lần thì khóa như đăng nhập. Trả 400 để không bị coi là hết phiên. */
  async confirmPassword(userId: string, password: string): Promise<void> {
    const user = (await this.db.pool.query('SELECT password_hash, locked_until FROM users WHERE id = $1', [userId])).rows[0];
    if (user && !user.password_hash) {
      throw passwordNotSet();
    }
    const now = this.now();
    const ok = !!user && (await verifyPassword(password, user.password_hash));
    const locked = !!user?.locked_until && new Date(user.locked_until) > now;
    if (ok && !locked) {
      // Có 2FA thì mật khẩu đúng chưa đủ để xóa số lần sai: không thì xen kẽ bước này để dò mã mãi được.
      await this.db.pool.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1 AND totp_enabled_at IS NULL', [userId]);
      return;
    }
    if (!ok && !locked) await this.countFailure(userId, now);
    throw new ApiError(HttpStatus.BAD_REQUEST, 'WRONG_PASSWORD', 'Mật khẩu không đúng, hoặc tài khoản đang tạm khóa do nhập sai nhiều lần');
  }

  /**
   * Thao tác 2FA cần mật khẩu và một mã: mã sai tính như đăng nhập sai (cùng bộ đếm, cùng khóa), không thì ai có
   * mật khẩu và phiên dò được 6 số. Vẫn trả 400 để không bị coi là hết phiên.
   */
  async withPasswordAndOtp<T>(userId: string, password: string, ip: string, run: () => Promise<T>): Promise<T> {
    const u = (await this.db.pool.query('SELECT email FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw invalidSession();
    const pair = `${ip}|${u.email}`;
    this.loginFails.check(pair);
    await this.confirmPassword(userId, password);
    let result: T;
    try {
      result = await run();
    } catch (e) {
      if (e instanceof ApiError && (e.getResponse() as { code?: string }).code === 'INVALID_OTP') {
        this.loginFails.count(pair);
        await this.countFailure(userId, this.now());
      }
      throw e;
    }
    this.loginFails.clear(pair);
    await this.db.pool.query('UPDATE users SET failed_logins = 0 WHERE id = $1', [userId]);
    return result;
  }

  /** Người đang đăng nhập theo header Authorization; null nếu không có phiên còn hiệu lực. */
  async identify(header: unknown, scope: 'portal' | 'admin' = 'portal'): Promise<{ userId: string; sessionId: string } | null> {
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    const claims = verifyJwt(header.slice(7), this.opts.jwtSecret, Math.floor(this.now().getTime() / 1000));
    if (!claims) return null;
    const activeScope = await this.sessionActive(claims.sub, claims.sid);
    if (!activeScope) return null;
    if (activeScope !== scope) {
      if (scope === 'admin') throw new ApiError(HttpStatus.FORBIDDEN, 'ADMIN_SESSION_REQUIRED', 'Vui lòng đăng nhập trang quản trị nền tảng');
      throw new ApiError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'Vui lòng đăng nhập Portal');
    }
    return { userId: claims.sub, sessionId: claims.sid };
  }

  /** Xác minh email: người mở thư phải đang đăng nhập đúng tài khoản đó, hoặc nhập đúng mật khẩu của nó. */
  async verifyEmail(body: unknown, ip: string, header: unknown) {
    const signedIn = await this.identify(header);
    // Có gửi phiên mà phiên hết hạn: báo 401 để Portal làm mới phiên rồi gọi lại, khỏi hỏi mật khẩu thừa.
    if (header !== undefined && !signedIn) throw invalidSession();
    return this.account.verify(body, ip, signedIn?.userId, (userId, password) => this.confirmPassword(userId, password));
  }

  /**
   * Xoay vòng refresh token. Dùng lại token đã bị thay thế (dấu hiệu bị đánh cắp)
   * → thu hồi cả family, buộc đăng nhập lại.
   */
  async refresh(body: unknown, userAgent?: string) {
    const { refreshToken } = parse(RefreshBody, body);
    const dot = refreshToken.indexOf('.');
    const sessionId = refreshToken.slice(0, dot);
    const secret = refreshToken.slice(dot + 1);
    if (dot < 1 || !/^[0-9a-f-]{36}$/i.test(sessionId) || !secret) throw invalidSession();

    const outcome = await this.db.withContext({}, async (c) => {
      // Khóa tài khoản trước phiên: đặt lại mật khẩu chạy xen giữa phải chờ, rồi thu hồi cả phiên mới tạo ở đây (S212).
      const owner = (await c.query('SELECT user_id FROM auth_sessions WHERE id = $1', [sessionId])).rows[0];
      const user = owner && await lockUser(c, owner.user_id);
      if (!user || user.disabled_at) return { error: 'invalid' as const };
      const r = await c.query(
        'SELECT id, user_id, family_id, refresh_hash, expires_at, revoked_at, replaced_by, remember, user_agent, scope, absolute_expires_at FROM auth_sessions WHERE id = $1 FOR UPDATE',
        [sessionId],
      );
      const s = r.rows[0];
      if (!s) return { error: 'invalid' as const };
      const a = Buffer.from(sha256(secret));
      const b = Buffer.from(s.refresh_hash);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return { error: 'invalid' as const };
      if (s.revoked_at) {
        if (s.replaced_by) {
          await c.query('UPDATE auth_sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [s.family_id]);
          return { error: 'reused' as const };
        }
        return { error: 'invalid' as const };
      }
      if (new Date(s.expires_at) <= this.now()) return { error: 'invalid' as const };
      if (s.scope === 'admin' && (s.absolute_expires_at <= this.now() || !(await this.adminActive(c, s.user_id)))) {
        return { error: 'invalid' as const };
      }
      // Portal và Admin làm mới từ máy chủ nên header lúc này là tên của máy chủ: giữ tên thiết bị lúc đăng nhập (S538).
      const tokens = await this.openSession(c, s.user_id, s.remember, s.user_agent ?? userAgent, s.family_id, s.absolute_expires_at);
      await c.query('UPDATE auth_sessions SET revoked_at = now(), replaced_by = $2 WHERE id = $1', [s.id, tokens.sessionId]);
      return { tokens };
    });
    // Ghi thu hồi family phải COMMIT trước khi trả lỗi, nên ném lỗi ở ngoài transaction.
    if ('error' in outcome) {
      if (outcome.error === 'reused') {
        throw new ApiError(HttpStatus.UNAUTHORIZED, 'REFRESH_REUSED', 'Phiên đăng nhập đã bị thu hồi vì dấu hiệu bất thường, hãy đăng nhập lại');
      }
      throw invalidSession();
    }
    return outcome.tokens;
  }

  async logout(sessionId: string): Promise<void> {
    await this.db.pool.query('UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [sessionId]);
  }

  async setLocale(userId: string, body: unknown) {
    const { locale } = parse(LocaleBody, body);
    await this.db.pool.query('UPDATE users SET locale = $2 WHERE id = $1', [userId, locale]);
    return { locale };
  }

  me(userId: string) {
    return this.db.withContext({ userId }, async (c) => {
      const u = await c.query(
        `SELECT id, email, name, locale, email_verified_at IS NOT NULL AS "emailVerified",
                totp_enabled_at IS NOT NULL AS "twoFactorEnabled", is_platform_admin() AS "isPlatformAdmin",
                EXISTS (SELECT 1 FROM platform_admins a WHERE a.user_id=users.id
                        AND a.role='SUPER' AND users.disabled_at IS NULL) AS "isPlatformOwner"
           FROM users WHERE id = $1`,
        [userId],
      );
      // Hạn mức để trang tạo cửa hàng báo trước, không chờ tới lỗi SHOP_LIMIT (S226).
      return { user: u.rows[0], merchants: await this.listMerchants(c, userId), shops: await shopQuota(c, userId) };
    });
  }

  async emailVerified(userId: string): Promise<boolean> {
    const r = await this.db.pool.query('SELECT email_verified_at IS NOT NULL AS v FROM users WHERE id = $1', [userId]);
    return r.rows[0]?.v === true;
  }

  private async adminActive(c: PoolClient, userId: string) {
    return (await c.query(`SELECT 1 FROM platform_admins a JOIN users u ON u.id=a.user_id
      WHERE a.user_id=$1 AND u.disabled_at IS NULL AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s))`, [userId])).rowCount === 1;
  }

  /** Scope lấy từ phiên còn hiệu lực trong DB, không nhận từ client. */
  async sessionActive(userId: string, sessionId: string): Promise<'portal' | 'admin' | null> {
    const r = await this.db.pool.query(
      `SELECT scope FROM auth_sessions WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at > $3
         AND EXISTS (SELECT FROM users WHERE id=$2 AND disabled_at IS NULL)
         AND (scope='portal' OR absolute_expires_at > $3)`,
      [sessionId, userId, this.now().toISOString()],
    );
    return r.rows[0]?.scope ?? null;
  }

  /** Vai trò của user trong shop (null nếu không phải thành viên) — chạy dưới RLS của shop đó. */
  membership(userId: string, merchantId: string, withFeatures = false): Promise<{ features: Partial<import('@saas/schema').FeatureFlags>; role: Role; status: string; plan_expires_at: Date | null } | null> {
    return this.db.withContext({ merchantId, userId }, async (c) => {
      const r = await c.query(
        `SELECT mm.role, m.status, m.plan_expires_at${withFeatures ? ', shop_feature_overrides() AS features' : ''}
         FROM merchant_members mm JOIN merchants m ON m.id = mm.merchant_id
         WHERE mm.merchant_id = $1 AND mm.user_id = $2`,
        [merchantId, userId],
      );
      return r.rows[0] ?? null;
    });
  }

  async listMerchants(c: PoolClient, userId: string) {
    const r = await c.query(
      `SELECT m.id, m.name, mm.role, a.id AS app_id, m.status, m.suspended_at, m.suspended_reason
       FROM merchant_members mm
       JOIN merchants m ON m.id = mm.merchant_id
       LEFT JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
       WHERE mm.user_id = $1 AND m.status <> 'deleted' ORDER BY m.created_at`,
      [userId],
    );
    return r.rows.map((row) => ({
      id: row.id, name: row.name, role: row.role as Role, appId: row.app_id as string | null,
      ...(row.status === 'suspended' && {
        suspended: {
          at: row.suspended_at?.toISOString() ?? null,
          ...(row.role === 'OWNER' && row.suspended_reason ? { reason: row.suspended_reason } : {}),
        },
      }),
    }));
  }

  /** Cấp phiên mới. Nơi gọi phải đang giữ khóa dòng `users` (lockUser) hoặc vừa tạo tài khoản trong cùng transaction. */
  async openSession(c: PoolClient, userId: string, remember: boolean, userAgent?: string, familyId: string = uuidv7(), deadline: Date | null = null) {
    const user = await lockUser(c, userId);
    if (!user) throw invalidSession();
    if (user.disabled_at) throw new ApiError(HttpStatus.FORBIDDEN, 'ACCOUNT_DISABLED', 'Tài khoản của bạn bị khóa. Vui lòng liên hệ hỗ trợ.');
    const sessionId = uuidv7();
    const secret = randomBytes(32).toString('base64url');
    const now = this.now();
    const iat = Math.floor(now.getTime() / 1000);
    // Ngày dùng gần nhất (S546): chỉ phiên Portal, chỉ ghi khi sang ngày mới theo giờ Việt Nam.
    const vnDay = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
    if (!deadline && (!user.last_seen_at || vnDay(user.last_seen_at) < vnDay(now))) {
      await c.query("SELECT set_config('app.user_id', $1, true)", [userId]);
      await c.query('SELECT account_seen($1)', [now]);
    }
    // Xoay mỗi 15 phút khi đang dùng, còn 30–45 phút sau lần thao tác cuối.
    const ttl = deadline ? Math.min(45 * 60, Math.floor((deadline.getTime() - now.getTime()) / 1000))
      : remember ? this.opts.refreshTtlSeconds : this.opts.shortSessionTtlSeconds;
    if (ttl <= 0) throw invalidSession();
    const accessTtl = Math.min(this.opts.accessTtlSeconds, ttl);
    await c.query(
      `INSERT INTO auth_sessions (id, user_id, family_id, refresh_hash, expires_at, user_agent, remember, scope, absolute_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        sessionId,
        userId,
        familyId,
        sha256(secret),
        new Date(now.getTime() + ttl * 1000).toISOString(),
        userAgent?.slice(0, 300) ?? null,
        remember,
        deadline ? 'admin' : 'portal',
        deadline,
      ],
    );
    return {
      sessionId,
      accessToken: signJwt({ sub: userId, sid: sessionId, iat, exp: iat + accessTtl }, this.opts.jwtSecret),
      refreshToken: `${sessionId}.${secret}`,
      expiresIn: accessTtl,
      refreshExpiresIn: ttl,
      remember,
    };
  }
}
