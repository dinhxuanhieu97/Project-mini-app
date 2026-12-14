import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { SecretBox } from '../alerts/secret-box';
import { ApiError, badRequest, emailNotVerified } from '../common/errors';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS, AUTH_OPTIONS } from '../tokens';
import type { AuthOptions } from './auth.service';
import { lockUser, type LockedUser } from './user-lock';
import { RECOVERY_CODE, newRecoveryCode, newTotpSecret, otpauthUri, recoveryHash, verifyTotp } from './totp';

export const TOTP_ISSUER = 'Mini App Portal';
export const RECOVERY_CODE_COUNT = 8;

/** Mã 6 số từ ứng dụng xác thực, hoặc mã dự phòng `xxxx-xxxx`. */
export const OtpInput = z
  .string()
  .trim()
  .toLowerCase()
  .refine((s) => /^\d{6}$/.test(s) || RECOVERY_CODE.test(s), 'Nhập mã 6 số trong ứng dụng xác thực hoặc một mã dự phòng');
const CodeBody = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Mã xác thực gồm 6 chữ số') }).strict();
export const PasswordCodeBody = z.object({ password: z.string().min(1).max(128), code: OtpInput }).strict();

export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) {
    throw badRequest(
      'Dữ liệu không hợp lệ',
      r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
    );
  }
  return r.data;
}

const invalidSession = () => new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_SESSION', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
const alreadyEnabled = () => new ApiError(HttpStatus.CONFLICT, 'TWO_FACTOR_ALREADY_ENABLED', 'Tài khoản đã bật xác thực 2 lớp');
const needVerifiedEmail = () => emailNotVerified('bật xác thực 2 lớp');

export const invalidOtp = () => new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_OTP', 'Mã xác thực không đúng hoặc đã dùng. Chờ mã mới trong ứng dụng rồi nhập lại.');

/** Thư báo khi bật/tắt 2FA: chủ tài khoản biết ngay nếu không phải mình làm. */
export function twoFactorMessage(kind: 'enabled' | 'disabled') {
  return kind === 'enabled'
    ? {
        subject: '[Mini App Portal] Đã bật xác thực 2 lớp',
        text: 'Tài khoản Mini App Portal của bạn vừa bật xác thực 2 lớp. Các phiên đăng nhập khác đã bị đăng xuất.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" ngay và liên hệ hỗ trợ.',
      }
    : {
        subject: '[Mini App Portal] Đã tắt xác thực 2 lớp',
        text: 'Tài khoản Mini App Portal của bạn vừa tắt xác thực 2 lớp. Nếu bạn là chủ cửa hàng, bạn sẽ không sửa được cửa hàng cho đến khi bật lại.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" ngay và liên hệ hỗ trợ.',
      };
}

/**
 * Xác thực 2 lớp bằng TOTP (S15, T5). Bí mật mã hóa bằng SecretBox; mã đã dùng không dùng lại được
 * (`totp_last_step`); mã dự phòng chỉ lưu băm, dùng một lần.
 * Kiểm mật khẩu trước thao tác nhạy cảm do controller gọi `AuthService.confirmPassword`.
 */
@Injectable()
export class TwoFactorService {
  private readonly log = new Logger('TwoFactorService');
  private readonly box: SecretBox;

  constructor(
    private readonly db: DbService,
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
    @Inject(ALERT_OPTIONS) private readonly alerts: AlertOptions,
  ) {
    this.box = new SecretBox(alerts.secretKey, 'totp-secret-v1');
  }

  private now() {
    return this.auth.now?.() ?? new Date();
  }

  private nowSeconds() {
    return Math.floor(this.now().getTime() / 1000);
  }

  async enabled(userId: string): Promise<boolean> {
    const r = await this.db.pool.query('SELECT totp_enabled_at IS NOT NULL AS on FROM users WHERE id = $1', [userId]);
    return r.rows[0]?.on === true;
  }

  /**
   * Bước 1: tạo bí mật chờ xác nhận. Gọi lại thì thay bí mật cũ (quét lại QR).
   * Cần email đã xác minh (S211): nếu không, người đăng ký trước bằng email của người khác khóa được chủ hộp thư ở ngoài.
   */
  async setup(userId: string) {
    const u = (await this.db.pool.query('SELECT email, email_verified_at, totp_enabled_at FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw invalidSession();
    if (u.totp_enabled_at) throw alreadyEnabled();
    if (!u.email_verified_at) throw needVerifiedEmail();
    const secret = newTotpSecret();
    await this.db.pool.query('UPDATE users SET totp_pending_enc = $2 WHERE id = $1', [userId, this.box.seal(secret)]);
    return { secret, otpauthUri: otpauthUri(secret, u.email, TOTP_ISSUER) };
  }

  /** Bước 2: nhập đúng một mã thì bật; trả mã dự phòng (hiện một lần) và đăng xuất các phiên khác. */
  async enable(userId: string, sessionId: string, body: unknown, ip: string) {
    const { code } = parse(CodeBody, body);
    const { email, codes } = await this.db.withContext({ userId }, async (c) => {
      const u = await this.lock(c, userId);
      // Mật khẩu vừa được đặt lại thì phiên này đã bị thu hồi: không cho yêu cầu đang dở bật 2FA (S211).
      const session = await c.query('SELECT 1 FROM auth_sessions WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL', [sessionId, userId]);
      if (!session.rowCount) throw invalidSession();
      if (u.totp_enabled_at) throw alreadyEnabled();
      if (!u.email_verified_at) throw needVerifiedEmail();
      if (!u.totp_pending_enc) throw new ApiError(HttpStatus.BAD_REQUEST, 'TWO_FACTOR_NOT_STARTED', 'Bấm "Bật xác thực 2 lớp" để lấy mã QR trước');
      const step = verifyTotp(this.box.open(u.totp_pending_enc), code, this.nowSeconds(), null);
      if (step === null) throw invalidOtp();
      await c.query(
        `UPDATE users SET totp_secret_enc = totp_pending_enc, totp_pending_enc = NULL, totp_enabled_at = $2, totp_last_step = $3 WHERE id = $1`,
        [userId, this.now(), step],
      );
      const list = await this.replaceCodes(c, userId);
      await c.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [userId, sessionId]);
      await this.event(c, userId, 'totp_enabled', ip);
      return { email: u.email, codes: list };
    });
    await this.notify(email, 'enabled');
    return { enabled: true, recoveryCodes: codes };
  }

  /** Tắt 2FA (mật khẩu đã kiểm ở controller); cần thêm một mã hợp lệ. */
  async disable(userId: string, code: string, ip: string) {
    const email = await this.db.withContext({ userId }, async (c) => {
      const u = await this.lock(c, userId);
      if (!u.totp_enabled_at) throw new ApiError(HttpStatus.CONFLICT, 'TWO_FACTOR_NOT_ENABLED', 'Tài khoản chưa bật xác thực 2 lớp');
      if (!(await this.consumeIn(c, u, code, ip))) throw invalidOtp();
      await c.query(
        'UPDATE users SET totp_secret_enc = NULL, totp_pending_enc = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = $1',
        [userId],
      );
      await c.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
      await this.event(c, userId, 'totp_disabled', ip);
      return u.email;
    });
    await this.notify(email, 'disabled');
    return { enabled: false };
  }

  /** Tạo bộ mã dự phòng mới (mật khẩu đã kiểm ở controller); bộ cũ hết hiệu lực. */
  regenerate(userId: string, code: string, ip: string) {
    return this.db.withContext({ userId }, async (c) => {
      const u = await this.lock(c, userId);
      if (!u.totp_enabled_at) throw new ApiError(HttpStatus.CONFLICT, 'TWO_FACTOR_NOT_ENABLED', 'Tài khoản chưa bật xác thực 2 lớp');
      if (!(await this.consumeIn(c, u, code, ip))) throw invalidOtp();
      const list = await this.replaceCodes(c, userId);
      await this.event(c, userId, 'recovery_codes_regenerated', ip);
      return { recoveryCodes: list };
    });
  }

  /** Dùng một mã lúc đăng nhập: true nếu đúng (mã TOTP mới hơn mã đã dùng, hoặc mã dự phòng chưa dùng). */
  consume(userId: string, code: string, ip: string): Promise<boolean> {
    return this.db.withContext({ userId }, async (c) => this.consumeIn(c, await this.lock(c, userId), code, ip));
  }

  private async lock(c: PoolClient, userId: string): Promise<LockedUser> {
    const u = await lockUser(c, userId);
    if (!u) throw invalidSession();
    return u;
  }

  private async consumeIn(
    c: PoolClient,
    u: LockedUser,
    raw: string,
    ip: string,
  ): Promise<boolean> {
    if (!u.totp_enabled_at || !u.totp_secret_enc) return false;
    const code = raw.trim().toLowerCase();
    if (RECOVERY_CODE.test(code)) {
      const r = await c.query('UPDATE recovery_codes SET used_at = $3 WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL', [
        u.id,
        recoveryHash(code),
        this.now(),
      ]);
      if (r.rowCount !== 1) return false;
      await this.event(c, u.id, 'recovery_code_used', ip);
      return true;
    }
    const last = u.totp_last_step === null ? null : Number(u.totp_last_step);
    const step = verifyTotp(this.box.open(u.totp_secret_enc), code, this.nowSeconds(), last);
    if (step === null) return false;
    await c.query('UPDATE users SET totp_last_step = $2 WHERE id = $1', [u.id, step]);
    return true;
  }

  private async replaceCodes(c: PoolClient, userId: string): Promise<string[]> {
    await c.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
    const list = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    for (const code of list) await c.query('INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1, $2)', [userId, recoveryHash(code)]);
    return list;
  }

  private event(c: PoolClient, userId: string, action: string, ip: string) {
    return c.query('INSERT INTO security_events (user_id, action, ip) VALUES ($1, $2, $3)', [userId, action, ip.slice(0, 64)]);
  }

  private async notify(email: string, kind: 'enabled' | 'disabled') {
    const smtp = this.alerts.platformSmtp;
    if (!smtp) return;
    await this.alerts.mailer.send(smtp, { to: [email], ...twoFactorMessage(kind) }).catch((e) => {
      this.log.warn(`Gửi thư 2FA lỗi: ${e instanceof Error ? e.message : e}`);
    });
  }
}
