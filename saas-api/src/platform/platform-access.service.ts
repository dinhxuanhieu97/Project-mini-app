import { HttpStatus, Injectable } from '@nestjs/common';
import { PLATFORM_PERMISSIONS, type PlatformRole } from '@saas/schema';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service';
import { invalidOtp, OtpInput, parse, TwoFactorService } from '../auth/two-factor.service';
import { ApiError, badRequest, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { DbService } from '../db/db.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

export const Confirmation = z.object({
  reason: z.string().trim().min(1).max(300),
  password: z.string().min(1).max(128),
  /** Bắt buộc khi người làm đã bật 2 lớp. */
  otp: z.union([z.literal(''), OtpInput]).optional(),
}).strict();
const Add = Confirmation.extend({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });
const Security = Confirmation.extend({ require2fa: z.boolean() });
const Filters = z.object({
  actorId: z.uuid().optional(), merchantId: z.uuid().optional(), action: z.string().trim().min(1).max(80).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
});

function staffError(e: { code?: string; message: string }): never {
  if (e.code === '42501') throw forbidden();
  if (e.code === 'PA001') throw new ApiError(HttpStatus.CONFLICT, 'STAFF_PROTECTED', e.message);
  if (e.code === 'PA002') throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'STAFF_NOT_READY', e.message);
  if (e.code === 'P0002') throw notFound('Không tìm thấy thành viên');
  throw e;
}

@Injectable()
export class PlatformAccessService {
  constructor(private readonly db: DbService, private readonly auth: AuthService, private readonly twoFactor: TwoFactorService) {}

  async login(body: unknown, ip: string, ua?: string) {
    const { user, accessToken, refreshToken, expiresIn, refreshExpiresIn, remember } = await this.auth.login(body, ua, ip,
      async (c, id) => { await c.query("SELECT platform_note('auth.login','user',$1,'Đăng nhập quản trị')", [id]); },
      (id, fn) => this.db.withPlatform(id, ip, fn));
    return { user: { locale: user.locale }, accessToken, refreshToken, expiresIn, refreshExpiresIn, remember };
  }

  logout(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      await c.query('SELECT platform_logout($1)', [a.sessionId]);
    }).catch(staffError);
  }

  me(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const row = (await c.query(`SELECT u.id, u.name, u.email, p.role,
        u.totp_enabled_at IS NOT NULL AS "twoFactorEnabled", s.expires_at AS "expiresAt",
        s.absolute_expires_at AS "absoluteExpiresAt" FROM users u JOIN platform_admins p ON p.user_id=u.id
        JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.id=$2 AND s.scope='admin'
        AND s.revoked_at IS NULL AND platform_can('overview.read')`, [a.userId, a.sessionId])).rows[0];
      if (!row) throw forbidden();
      return { ...row, permissions: PLATFORM_PERMISSIONS[row.role as PlatformRole] };
    });
  }

  staff(a: PlatformContext, query: unknown) {
    const paging = readPaging(query);
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const page = pageAt(paging, (await c.query("SELECT count(*)::int AS n FROM platform_admins WHERE platform_can('staff.manage')")).rows[0].n);
      const items = (await c.query(`SELECT u.id, u.email, u.name, p.role, u.totp_enabled_at IS NOT NULL AS "twoFactorEnabled", p.created_at AS "createdAt", p.updated_at AS "updatedAt"
        FROM platform_admins p JOIN users u ON u.id=p.user_id WHERE platform_can('staff.manage')
        ORDER BY p.created_at, u.id LIMIT $1 OFFSET $2`, limitOffset(page))).rows;
      return { ...page, items };
    });
  }

  /** Trên màn hình chỉ thêm Quản trị viên; SUPER cấp bằng lệnh (BR-A02). */
  addStaff(a: PlatformContext, body: unknown) {
    const input = parse(Add, body);
    return this.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        const target = (await c.query('SELECT id FROM users WHERE email=$1 FOR UPDATE', [input.email])).rows[0]?.id;
        if (!target) throw notFound('Không tìm thấy tài khoản Portal');
        if ((await c.query("SELECT 1 FROM platform_admins WHERE user_id=$1 AND role='ADMIN'", [target])).rowCount) throw badRequest('Tài khoản đã có trong đội');
        await c.query("SELECT platform_set_staff($1,'ADMIN',$2)", [target, input.reason]);
        return { ok: true };
      }).catch(staffError));
  }

  removeStaff(a: PlatformContext, id: string, body: unknown) {
    const input = parse(Confirmation, body);
    return this.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        await c.query('SELECT platform_remove_staff($1,$2)', [id, input.reason]);
        return { ok: true };
      }).catch(staffError));
  }

  /** Mức 3 (BR-A04): mật khẩu, thêm mã 2 lớp nếu người làm đã bật. */
  confirmed<T>(a: PlatformContext, input: { password: string; otp?: string }, run: () => Promise<T>, options?: { requireOtp: boolean }): Promise<T> {
    return this.auth.withPasswordAndOtp(a.userId, input.password, a.ip, async () => {
      if (options?.requireOtp || await this.twoFactor.enabled(a.userId)) {
        if (!input.otp) throw badRequest('Nhập mã xác thực 2 lớp', [{ path: ['otp'], message: 'Nhập mã xác thực 2 lớp' }]);
        if (!(await this.twoFactor.consume(a.userId, input.otp, a.ip))) throw invalidOtp();
      }
      return run();
    });
  }

  security(a: PlatformContext) {
    return this.db.withPlatform(a.userId, a.ip, async (c) =>
      (await c.query(`SELECT require_2fa AS "require2fa", updated_at AS "updatedAt",
        (SELECT count(*)::int FROM platform_admins p JOIN users u ON u.id=p.user_id WHERE u.totp_enabled_at IS NULL) AS "without2fa"
        FROM platform_settings`)).rows[0]);
  }

  /** Công tắc bắt buộc 2 lớp cho cả đội (BR-A03). */
  setSecurity(a: PlatformContext, body: unknown) {
    const input = parse(Security, body);
    return this.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        await c.query('SELECT platform_set_require_2fa($1,$2)', [input.require2fa, input.reason]);
        return { ok: true };
      }).catch(staffError));
  }

  audit(a: PlatformContext, query: unknown) {
    const paging = readPaging(query);
    const f = parse(Filters, query);
    if (f.from && f.to && f.from > f.to) throw badRequest('Ngày kết thúc phải từ ngày bắt đầu trở đi');
    const args = [f.actorId, f.merchantId, f.action, f.from, f.to];
    const where = `FROM platform_audit_log WHERE ($1::uuid IS NULL OR actor_id=$1) AND ($2::uuid IS NULL OR merchant_id=$2)
      AND ($3::text IS NULL OR action=$3) AND ($4::date IS NULL OR created_at >= $4::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND ($5::date IS NULL OR created_at < ($5::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const page = pageAt(paging, (await c.query(`SELECT count(*)::int AS n ${where}`, args)).rows[0].n);
      const items = (await c.query(`SELECT id, created_at AS "createdAt", actor_id AS "actorId", actor_email AS "actorEmail",
        actor_role AS "actorRole", action, target_type AS "targetType", target_id AS "targetId", target_label AS "targetLabel",
        merchant_id AS "merchantId", before, after, reason, ip ${where} ORDER BY created_at DESC, id DESC LIMIT $6 OFFSET $7`,
        [...args, ...limitOffset(page)])).rows;
      return { ...page, items };
    });
  }
}
