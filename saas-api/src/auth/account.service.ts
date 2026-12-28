import { HttpStatus, Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { ApiError, badRequest } from '../common/errors';
import { MAIL, localeForRequester, requestLocale, type UserLocale } from '../common/mail-text';
import type { IpLimiter } from '../common/ip-limiter';
import { limiter, tooManyRequests, type RateLimits } from '../common/rate-limits';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS, AUTH_OPTIONS, RATE_LIMITS } from '../tokens';
import type { AuthOptions } from './auth.service';
import { PASSWORD_RULE, hashPassword } from './password';
import { lockUser, type InSameTx } from './user-lock';

/** Liên kết đặt lại mật khẩu sống 30 phút; liên kết xác minh email sống 3 ngày. */
export const RESET_TTL_MINUTES = 30;
export const VERIFY_TTL_HOURS = 72;

const Email = z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254));
const Token = z.string().regex(/^[A-Za-z0-9_-]{40,60}$/, 'Liên kết không hợp lệ');
const ForgotBody = z.object({ email: Email }).strict();
const ResetBody = z
  .object({ token: Token, password: z.string().min(PASSWORD_RULE.min, `Mật khẩu tối thiểu ${PASSWORD_RULE.min} ký tự`).max(PASSWORD_RULE.max) })
  .strict();
const VerifyBody = z.object({ token: Token, password: z.string().min(1).max(PASSWORD_RULE.max).optional() }).strict();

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

const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');
const mailUnavailable = () =>
  new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'MAIL_UNAVAILABLE', 'Hệ thống chưa gửi được email. Vui lòng liên hệ hỗ trợ.');
const mailFailed = () => new ApiError(HttpStatus.BAD_GATEWAY, 'MAIL_FAILED', 'Chưa gửi được email. Vui lòng thử lại sau ít phút.');
const invalidLink = (what: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_TOKEN', `Liên kết ${what} không hợp lệ, đã dùng hoặc đã hết hạn. Hãy yêu cầu liên kết mới.`);

type Kind = 'reset_password' | 'verify_email' | 'change_email';

/** Thư tài khoản. Không chứa mật khẩu; liên kết chỉ dùng được một lần. */
export function accountMessage(kind: Kind | 'password_changed', link: string | null, locale: UserLocale = 'vi') {
  const text = MAIL[locale];
  if (kind === 'reset_password') return text.reset(link, RESET_TTL_MINUTES);
  if (kind === 'change_email') return text.changeEmail(link, VERIFY_TTL_HOURS / 24);
  return kind === 'verify_email' ? text.verify(link, VERIFY_TTL_HOURS / 24) : text.passwordChanged;
}

/** Quên/đặt lại mật khẩu và xác minh email (T2). Gửi bằng SMTP của nền tảng. */
@Injectable()
export class AccountService implements OnModuleDestroy {
  private readonly log = new Logger('AccountService');
  private readonly mailIp: IpLimiter;
  private readonly mailEmail: IpLimiter;
  private readonly tokenIp: IpLimiter;
  /** Việc gửi thư quên mật khẩu đang chạy nền. */
  private readonly background = new Set<Promise<void>>();

  constructor(
    private readonly db: DbService,
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
    @Inject(ALERT_OPTIONS) private readonly alerts: AlertOptions,
    @Inject(RATE_LIMITS) limits: RateLimits,
  ) {
    this.mailIp = limiter(limits.mailPerIp, 3600, limits);
    this.mailEmail = limiter(limits.mailPerEmail, 3600, limits, () =>
      tooManyRequests('Đã gửi nhiều thư tới email này. Kiểm tra hộp thư (cả mục thư rác) hoặc thử lại sau 1 giờ.'),
    );
    this.tokenIp = limiter(limits.tokenPerIp, 3600, limits);
  }

  onModuleDestroy(): Promise<void> {
    return this.idle();
  }

  /** Chờ các thư đang gửi nền xong (khi tắt máy chủ và trong test). */
  async idle(): Promise<void> {
    await Promise.all(this.background);
  }

  private now() {
    return this.auth.now?.() ?? new Date();
  }

  private link(path: string, token: string) {
    return `${(this.alerts.portalUrl ?? '').replace(/\/+$/, '')}${path}?token=${token}`;
  }

  /** Tạo mã mới (mã cùng loại chưa dùng bị hủy) và gửi thư. */
  private async issue(userId: string, email: string, kind: Kind, asked: UserLocale | null | undefined = requestLocale.getStore()): Promise<void> {
    const smtp = this.alerts.platformSmtp;
    if (!smtp) throw mailUnavailable();
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const ttlMs = kind === 'reset_password' ? RESET_TTL_MINUTES * 60_000 : VERIFY_TTL_HOURS * 3600_000;
    const locale = await this.db.withContext({ userId }, async (c) => {
      // Hai yêu cầu cùng lúc phải lần lượt: yêu cầu sau hủy được mã của yêu cầu trước (S213).
      const u = await lockUser(c, userId);
      // Đề nghị đổi email vừa bị hủy hoặc thay: không tạo mã cho địa chỉ cũ.
      if (kind === 'change_email' && u?.pending_email !== email) return null;
      await c.query('UPDATE account_tokens SET used_at = $3 WHERE user_id = $1 AND kind = $2 AND used_at IS NULL', [userId, kind, now]);
      await c.query('INSERT INTO account_tokens (user_id, kind, token_hash, email, expires_at) VALUES ($1, $2, $3, $4, $5)', [
        userId,
        kind,
        sha256(token),
        email,
        new Date(now.getTime() + ttlMs),
      ]);
      return asked ?? ((await c.query('SELECT locale FROM users WHERE id = $1', [userId])).rows[0].locale as UserLocale);
    });
    if (!locale) return;
    const msg = accountMessage(kind, this.link(kind === 'reset_password' ? '/reset-password' : '/verify-email', token), locale);
    try {
      await this.alerts.mailer.send(smtp, { to: [email], ...msg });
    } catch (e) {
      this.log.warn(`Gửi thư ${kind} lỗi`);
      throw mailFailed();
    }
  }

  /** Gửi thư xác minh ngay sau đăng ký. Lỗi không làm hỏng đăng ký: người dùng gửi lại được trong Portal. */
  async afterRegister(userId: string, email: string): Promise<void> {
    if (!this.alerts.platformSmtp) return;
    await this.issue(userId, email, 'verify_email').catch(() => undefined);
  }

  /**
   * Luôn trả cùng một kết quả, cùng thời gian, dù email có tài khoản hay không và dù gửi thư được hay không (S89).
   * Vì vậy tra tài khoản, tạo mã và gửi thư đều chạy nền; lỗi chỉ ghi log, người dùng yêu cầu lại nếu không thấy thư.
   */
  async forgot(body: unknown, ip: string) {
    const { email } = parse(ForgotBody, body);
    if (!this.alerts.platformSmtp) throw mailUnavailable();
    this.mailIp.hit(ip);
    this.mailEmail.hit(email);
    const job = this.sendReset(email)
      .catch((e) => this.log.error(`Quên mật khẩu: chưa gửi được thư: ${e instanceof Error ? e.message : e}`))
      .finally(() => this.background.delete(job));
    this.background.add(job);
    return { ok: true };
  }

  /** Hỗ trợ đã kiểm quyền và ghi nhật ký. Không tiêu hạn mức IP của khách. */
  async supportMail(userId: string, email: string, kind: Kind) {
    this.reserveMail(email);
    await this.issue(userId, email, kind, null);
  }

  /** Kiểm SMTP và hạn mức thư TRƯỚC khi ghi đề nghị đổi email, rồi mới gửi bằng `sendReserved`. */
  reserveMail(email: string) {
    if (!this.alerts.platformSmtp) throw mailUnavailable();
    this.mailEmail.hit(email);
  }

  sendReserved(userId: string, email: string, kind: Kind) {
    return this.issue(userId, email, kind, null);
  }

  private async sendReset(email: string): Promise<void> {
    const u = (await this.db.pool.query('SELECT id, email FROM users WHERE email = $1', [email])).rows[0];
    if (u) await this.issue(u.id, u.email, 'reset_password');
  }

  /** Chủ của một mã, tra trước khi mở transaction để khóa tài khoản trước rồi mới khóa mã. */
  private async tokenOwner(token: string, kind: Kind): Promise<string | undefined> {
    const r = await this.db.pool.query('SELECT user_id FROM account_tokens WHERE token_hash = $1 AND kind = $2', [sha256(token), kind]);
    return r.rows[0]?.user_id;
  }

  /** Đọc lại mã dưới khóa tài khoản; false nếu đã dùng, hết hạn hoặc email đã đổi. */
  private async usableToken(c: PoolClient, token: string, kind: Kind, currentEmail: string, now: Date): Promise<boolean> {
    const t = (await c.query('SELECT email, expires_at, used_at FROM account_tokens WHERE token_hash = $1 AND kind = $2', [sha256(token), kind])).rows[0];
    return !!t && !t.used_at && new Date(t.expires_at) > now && t.email === currentEmail;
  }

  /** Đặt mật khẩu mới: mở khóa, coi email đã xác minh (vừa nhận được thư), thu hồi mọi phiên đăng nhập. */
  async reset(body: unknown, ip: string) {
    this.tokenIp.hit(ip);
    const b = parse(ResetBody, body);
    const passwordHash = await hashPassword(b.password);
    const now = this.now();
    const userId = await this.tokenOwner(b.token, 'reset_password');
    if (!userId) throw invalidLink('đặt lại mật khẩu');
    const email = await this.db.withContext({ userId }, async (c) => {
      const u = await lockUser(c, userId);
      if (!u || !(await this.usableToken(c, b.token, 'reset_password', u.email, now))) return null;
      if (!u.email_verified_at) {
        // 2FA bật khi chưa ai chứng minh sở hữu email này (S211): chủ hộp thư vừa chứng minh, gỡ 2FA cũ để vào được.
        await c.query('UPDATE users SET totp_secret_enc = NULL, totp_pending_enc = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = $1', [userId]);
        await c.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
        // Cùng lý do: Google/Facebook được nối lúc email chưa ai xác minh có thể là của người khai hộ email này (S279).
        const dropped = await c.query('DELETE FROM user_identities WHERE user_id = $1', [userId]);
        if (dropped.rowCount) {
          await c.query("INSERT INTO security_events (user_id, action, ip) VALUES ($1, 'identity_unlinked', $2)", [userId, ip.slice(0, 64)]);
        }
        if (u.totp_enabled_at) {
          await c.query("INSERT INTO security_events (user_id, action, ip) VALUES ($1, 'totp_disabled', $2)", [userId, ip.slice(0, 64)]);
        }
      }
      await c.query(
        `UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, email_verified_at = coalesce(email_verified_at, $3)
         WHERE id = $1`,
        [userId, passwordHash, now],
      );
      await c.query("UPDATE account_tokens SET used_at = $2 WHERE user_id = $1 AND kind = 'reset_password' AND used_at IS NULL", [userId, now]);
      await c.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      return u.email;
    });
    if (!email) throw invalidLink('đặt lại mật khẩu');
    await this.tellPasswordChanged(email);
    return { ok: true };
  }

  /** Đổi mật khẩu khi đang đăng nhập (nơi gọi đã kiểm mật khẩu cũ): giữ phiên này, thu hồi mọi phiên khác và liên kết đặt lại đã gửi. */
  async changePassword(userId: string, sessionId: string, password: string, also?: InSameTx) {
    const passwordHash = await hashPassword(password);
    const email = await this.db.withContext({ userId }, async (c) => {
      const u = await lockUser(c, userId);
      // Mật khẩu vừa được đặt lại qua thư thì phiên này đã bị thu hồi: không được ghi đè mật khẩu đó (S211).
      const alive = await c.query('SELECT 1 FROM auth_sessions WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL', [sessionId, userId]);
      if (!u || !alive.rowCount) throw new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_SESSION', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
      await c.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]);
      await c.query("UPDATE account_tokens SET used_at = $2 WHERE user_id = $1 AND kind = 'reset_password' AND used_at IS NULL", [userId, this.now()]);
      await c.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [userId, sessionId]);
      await also?.(c);
      return u.email;
    });
    await this.tellPasswordChanged(email);
    return { ok: true };
  }

  /** Báo cho chủ tài khoản; lỗi gửi không làm hỏng việc đổi mật khẩu. */
  private async tellPasswordChanged(email: string): Promise<void> {
    const smtp = this.alerts.platformSmtp;
    if (!smtp) return;
    await localeForRequester(this.db.pool, email)
      .then((locale) => this.alerts.mailer.send(smtp, { to: [email], ...accountMessage('password_changed', null, locale) }))
      .catch(() => undefined);
  }

  /**
   * Mở được thư là sở hữu hộp thư, chưa chắc là người đã đăng ký: ai cũng đăng ký hộ được email của người khác, và chủ hộp thư
   * bấm vào là hợp thức hóa tài khoản đó. Vì vậy phải đúng người của tài khoản: đang đăng nhập nó hoặc biết mật khẩu.
   * Chưa đủ thì trả `verified: false` kèm bước cần làm, liên kết vẫn dùng được. Không phải mình đăng ký thì đặt lại mật khẩu (`reset`).
   */
  async verify(body: unknown, ip: string, signedInAs: string | undefined, confirmPassword: (userId: string, password: string) => Promise<void>) {
    this.tokenIp.hit(ip);
    const { token, password } = parse(VerifyBody, body);
    const now = this.now();
    const found = await this.db.pool.query(
      "SELECT user_id, kind FROM account_tokens WHERE token_hash = $1 AND kind IN ('verify_email', 'change_email')",
      [sha256(token)],
    );
    if (!found.rows[0]) throw invalidLink('xác minh email');
    const { user_id: userId, kind } = found.rows[0] as { user_id: string; kind: Kind };
    const change = kind === 'change_email';
    // Liên kết đổi email so với địa chỉ đang chờ, liên kết xác minh so với email hiện tại: không áp chéo được.
    const target = (u: { email: string; pending_email: string | null }) => (change ? u.pending_email : u.email);
    if (signedInAs !== userId) {
      const u = (await this.db.pool.query('SELECT email, pending_email, password_hash IS NOT NULL AS pw FROM users WHERE id = $1', [userId])).rows[0];
      const address = u && target(u);
      const usable = !!address && (await this.db.withContext({ userId }, (c) => this.usableToken(c, token, kind, address, now)));
      if (!usable) throw invalidLink('xác minh email');
      // Chỉ trả địa chỉ nhận thư: người cầm thư có thể không phải chủ tài khoản, không lộ email đang đăng nhập.
      if (!u.pw || !password) return { email: address as string, verified: false, needs: u.pw ? ('password' as const) : ('login' as const), ...(change && { change }) };
      await confirmPassword(userId, password);
    }
    const email = await this.db.withContext({ userId }, async (c) => {
      const u = await lockUser(c, userId);
      const address = u && target(u);
      if (!u || !address || !(await this.usableToken(c, token, kind, address, now))) return null;
      if (change) return (await c.query('SELECT account_apply_email($1, $2, $3) AS e', [sha256(token), now, ip])).rows[0].e as string | null;
      await c.query("UPDATE account_tokens SET used_at = $2 WHERE user_id = $1 AND kind = 'verify_email' AND used_at IS NULL", [userId, now]);
      await c.query('UPDATE users SET email_verified_at = coalesce(email_verified_at, $2) WHERE id = $1', [userId, now]);
      return u.email;
    }).catch((e) => {
      if (e.code === 'PA005') throw new ApiError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email đã được đăng ký');
      throw e;
    });
    if (!email) throw invalidLink('xác minh email');
    return { email, verified: true, ...(change && { change }) };
  }

  /** Gửi lại thư xác minh cho người đang đăng nhập. */
  async resend(userId: string, ip: string) {
    const u = (await this.db.pool.query('SELECT email, email_verified_at FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_SESSION', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    if (u.email_verified_at) return { verified: true };
    if (!this.alerts.platformSmtp) throw mailUnavailable();
    this.mailIp.hit(ip);
    this.mailEmail.hit(u.email);
    await this.issue(userId, u.email, 'verify_email');
    return { verified: false, sent: true };
  }
}
