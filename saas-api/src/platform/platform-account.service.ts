import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { AccountService } from '../auth/account.service';
import { AuthService } from '../auth/auth.service';
import { PASSWORD_RULE } from '../auth/password';
import { EnableBody, parse, PasswordCodeBody, TwoFactorService } from '../auth/two-factor.service';
import { lockUser } from '../auth/user-lock';
import { badRequest, notFound } from '../common/errors';
import { DbService } from '../db/db.service';
import type { PlatformContext } from './platform-admin.guard';

const NameBody = z.object({ name: z.string().trim().min(1).max(120) }).strict();
const PasswordBody = z
  .object({
    current: z.string().min(1).max(PASSWORD_RULE.max),
    password: z.string().min(PASSWORD_RULE.min, `Mật khẩu tối thiểu ${PASSWORD_RULE.min} ký tự`).max(PASSWORD_RULE.max),
  })
  .strict();

type Action = 'name' | 'password' | 'session' | 'sessions' | '2fa_on' | '2fa_off' | 'recovery_codes';

/** Người trong đội tự quản lý tài khoản của mình (S538). Mọi câu lệnh chỉ lọc theo `a.userId`, không nhận mã tài khoản từ ngoài. */
@Injectable()
export class PlatformAccountService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  rename(a: PlatformContext, body: unknown) {
    const { name } = parse(NameBody, body);
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const before = (await c.query('SELECT name FROM users WHERE id = $1 FOR UPDATE', [a.userId])).rows[0].name;
      if (before !== name) {
        await c.query('UPDATE users SET name = $2 WHERE id = $1', [a.userId, name]);
        await this.note(a, 'name', { name: before }, { name })(c);
      }
      return { name };
    });
  }

  async changePassword(a: PlatformContext, body: unknown) {
    const b = parse(PasswordBody, body);
    // Không dùng withPasswordAndOtp: bước này không hỏi mã nên không được xóa số lần nhập sai mã 2 lớp.
    await this.auth.confirmPassword(a.userId, b.current);
    if (b.password === b.current) {
      const message = 'Mật khẩu mới phải khác mật khẩu hiện tại';
      throw badRequest(message, [{ path: ['password'], message }]);
    }
    return this.account.changePassword(a.userId, a.sessionId, b.password, this.note(a, 'password'));
  }

  /** Mỗi lần làm mới tạo một phiên mới, nên giờ tạo của phiên còn sống là lần hoạt động gần nhất (sai số một chu kỳ làm mới). */
  async sessions(a: PlatformContext) {
    const { rows } = await this.db.pool.query(
      `SELECT id, scope, user_agent AS "userAgent", created_at AS "lastActiveAt", id = $2 AS current FROM auth_sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > $3 ORDER BY id = $2 DESC, created_at DESC`,
      [a.userId, a.sessionId, this.auth.clock()],
    );
    return { items: rows };
  }

  /** Thu hồi cả lượt đăng nhập (`family_id`): phiên trong danh sách có thể vừa được làm mới sang mã khác. */
  revoke(a: PlatformContext, id: string) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      await lockUser(c, a.userId);
      const family = (await c.query('SELECT family_id FROM auth_sessions WHERE id = $1 AND user_id = $2', [id, a.userId])).rows[0]?.family_id;
      if (!family) throw notFound('Không tìm thấy thiết bị này');
      if ((await c.query('SELECT 1 FROM auth_sessions WHERE id = $1 AND family_id = $2', [a.sessionId, family])).rowCount) {
        throw badRequest('Đây là máy bạn đang dùng. Bấm Đăng xuất trong menu tài khoản để rời máy này.');
      }
      const r = await c.query('UPDATE auth_sessions SET revoked_at = now() WHERE family_id = $1 AND user_id = $2 AND revoked_at IS NULL', [family, a.userId]);
      if (r.rowCount) await this.note(a, 'session')(c);
      return { ok: true };
    });
  }

  revokeOthers(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      await lockUser(c, a.userId);
      const r = await c.query('UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [a.userId, a.sessionId]);
      if (r.rowCount) await this.note(a, 'sessions')(c);
      return { ok: true };
    });
  }

  setup(a: PlatformContext) {
    return this.twoFactor.setup(a.userId);
  }

  async enable(a: PlatformContext, body: unknown) {
    const b = parse(EnableBody, body);
    await this.auth.confirmPassword(a.userId, b.password);
    return this.twoFactor.enable(a.userId, a.sessionId, b.code, a.ip, this.note(a, '2fa_on'));
  }

  disable(a: PlatformContext, body: unknown) {
    const b = parse(PasswordCodeBody, body);
    return this.auth.withPasswordAndOtp(a.userId, b.password, a.ip, () => this.twoFactor.disable(a.userId, b.code, a.ip, this.note(a, '2fa_off')));
  }

  recoveryCodes(a: PlatformContext, body: unknown) {
    const b = parse(PasswordCodeBody, body);
    return this.auth.withPasswordAndOtp(a.userId, b.password, a.ip, () => this.twoFactor.regenerate(a.userId, b.code, a.ip, this.note(a, 'recovery_codes')));
  }

  /** Nhật ký nền tảng, chạy trong transaction của thay đổi (BR-A05). Dịch vụ đăng nhập mở transaction thường nên phải bật ngữ cảnh ở đây. */
  private note(a: PlatformContext, action: Action, before: object | null = null, after: object | null = null) {
    return async (c: PoolClient) => {
      await c.query("SELECT set_config('app.platform','on',true), set_config('app.ip',$1,true)", [a.ip]);
      await c.query('SELECT platform_account_note($1,$2,$3)', ['account.' + action, before, after]);
    };
  }
}
