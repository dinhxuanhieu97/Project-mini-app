import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { lockUser } from '../auth/user-lock';
import type { AuthContext } from '../auth/auth.guard';
import type { AuthOptions, Role } from '../auth/auth.service';
import { parse } from '../auth/two-factor.service';
import { ApiError } from '../common/errors';
import { MAIL, localeOfEmail, type UserLocale } from '../common/mail-text';
import type { IpLimiter } from '../common/ip-limiter';
import { limiter, tooManyRequests, type RateLimits } from '../common/rate-limits';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS, AUTH_OPTIONS, RATE_LIMITS } from '../tokens';

export const INVITE_TTL_DAYS = 7;
/** Số lời mời đang chờ tối đa của một shop (chặn dùng shop để gửi thư hàng loạt). */
export const MAX_PENDING_INVITES = 20;

const RoleInput = z.enum(['OWNER', 'ADMIN', 'STAFF'], { message: 'Vai trò phải là OWNER, ADMIN hoặc STAFF' });
const Email = z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254));
const InviteBody = z.object({ email: Email, role: RoleInput }).strict();
const RoleBody = z.object({ role: RoleInput }).strict();
export const InviteToken = z.string().regex(/^[A-Za-z0-9_-]{40,60}$/, 'Liên kết mời không hợp lệ');
const TokenBody = z.object({ token: InviteToken }).strict();

const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');
const invalidInvite = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_TOKEN', 'Lời mời không hợp lệ, đã dùng, đã bị hủy hoặc đã hết hạn. Nhờ cửa hàng gửi lời mời mới.');
const mailUnavailable = () => new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'MAIL_UNAVAILABLE', 'Hệ thống chưa gửi được email. Vui lòng liên hệ hỗ trợ.');
const lastOwner = () =>
  new ApiError(HttpStatus.CONFLICT, 'LAST_OWNER', 'Cửa hàng phải còn ít nhất một chủ (OWNER). Cấp vai trò OWNER cho người khác trước.');
const forbidden = (msg: string) => new ApiError(HttpStatus.FORBIDDEN, 'FORBIDDEN', msg);

export const inviteMessage = (shop: string, inviter: string, role: Role, link: string, locale: UserLocale = 'vi') =>
  MAIL[locale].invite({ shop, inviter, role, link, days: INVITE_TTL_DAYS });

export interface PendingInvite {
  id: string;
  merchant_id: string;
  merchant_name: string;
  email: string;
  role: Role;
}

/** Mời và quản lý thành viên shop (S14, T5). Mọi truy vấn chạy dưới RLS của shop. */
@Injectable()
export class MembersService {
  private readonly log = new Logger('MembersService');
  private readonly mailIp: IpLimiter;
  private readonly mailEmail: IpLimiter;
  private readonly tokenIp: IpLimiter;

  constructor(
    private readonly db: DbService,
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
    @Inject(ALERT_OPTIONS) private readonly alerts: AlertOptions,
    @Inject(RATE_LIMITS) limits: RateLimits,
  ) {
    this.mailIp = limiter(limits.mailPerIp, 3600, limits);
    this.mailEmail = limiter(limits.mailPerEmail, 3600, limits, () =>
      tooManyRequests('Đã gửi nhiều thư tới email này. Nhờ người được mời kiểm tra hộp thư (cả mục thư rác) hoặc thử lại sau 1 giờ.'),
    );
    this.tokenIp = limiter(limits.tokenPerIp, 3600, limits);
  }

  private now() {
    return this.auth.now?.() ?? new Date();
  }

  list(merchantId: string) {
    return this.db.withContext({ merchantId }, async (c) => {
      const members = await c.query(
        `SELECT mm.user_id AS "userId", u.name, u.email, mm.role, u.totp_enabled_at IS NOT NULL AS "twoFactorEnabled", mm.created_at AS "joinedAt"
         FROM merchant_members mm JOIN users u ON u.id = mm.user_id
         WHERE mm.merchant_id = $1
         ORDER BY CASE mm.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END, mm.created_at`,
        [merchantId],
      );
      const invites = await c.query(
        `SELECT id, email, role, expires_at AS "expiresAt", created_at AS "createdAt" FROM merchant_invites
         WHERE merchant_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2 ORDER BY created_at DESC`,
        [merchantId, this.now()],
      );
      return { members: members.rows, invites: invites.rows };
    });
  }

  /** OWNER mời mọi vai trò; ADMIN chỉ mời STAFF. Mời lại cùng email thì hủy lời mời cũ. */
  async invite(a: AuthContext, body: unknown, ip: string) {
    const b = parse(InviteBody, body);
    if (a.role !== 'OWNER' && b.role !== 'STAFF') throw forbidden('Quản lý (ADMIN) chỉ mời được Nhân viên (STAFF)');
    const smtp = this.alerts.platformSmtp;
    if (!smtp) throw mailUnavailable();
    this.mailIp.hit(ip);
    this.mailEmail.hit(b.email);
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const id = uuidv7();
    const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 86400_000);
    const meta = await this.db.withContext({ merchantId: a.merchantId, userId: a.userId }, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`invites:${a.merchantId}`]);
      const member = await c.query(
        'SELECT 1 FROM merchant_members mm JOIN users u ON u.id = mm.user_id WHERE mm.merchant_id = $1 AND u.email = $2',
        [a.merchantId, b.email],
      );
      if (member.rowCount) throw new ApiError(HttpStatus.CONFLICT, 'ALREADY_MEMBER', 'Email này đã là thành viên của cửa hàng');
      // Cùng quy tắc với thu hồi: ADMIN không thu hồi được lời mời OWNER hoặc ADMIN còn lại cùng email (S220).
      // Lời mời đã hết hạn không còn hiệu lực nên không chặn (S222).
      const old = await c.query(
        'SELECT role FROM merchant_invites WHERE merchant_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $3',
        [a.merchantId, b.email, now],
      );
      if (a.role !== 'OWNER' && old.rows.some((r: { role: Role }) => r.role !== 'STAFF')) {
        throw forbidden('Quản lý (ADMIN) chỉ thu hồi được lời mời Nhân viên (STAFF). Nhờ chủ cửa hàng xử lý.');
      }
      await c.query(
        'UPDATE merchant_invites SET revoked_at = $3 WHERE merchant_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL',
        [a.merchantId, b.email, now],
      );
      const pending = await c.query(
        'SELECT count(*)::int AS n FROM merchant_invites WHERE merchant_id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2',
        [a.merchantId, now],
      );
      if (pending.rows[0].n >= MAX_PENDING_INVITES) {
        throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'INVITE_LIMIT', `Mỗi cửa hàng có tối đa ${MAX_PENDING_INVITES} lời mời đang chờ. Hủy bớt lời mời cũ.`);
      }
      await c.query(
        'INSERT INTO merchant_invites (id, merchant_id, email, role, token_hash, invited_by, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [id, a.merchantId, b.email, b.role, sha256(token), a.userId, expiresAt],
      );
      await this.event(c, a, 'member_invited', { email: b.email, role: b.role, ip });
      const r = await c.query('SELECT m.name AS shop, u.name AS inviter, u.locale FROM merchants m, users u WHERE m.id = $1 AND u.id = $2', [a.merchantId, a.userId]);
      // Người được mời đã có tài khoản thì theo ngôn ngữ của họ, chưa có thì theo người mời.
      return { ...(r.rows[0] as { shop: string; inviter: string }), locale: (await localeOfEmail(c, b.email)) ?? (r.rows[0].locale as UserLocale) };
    });
    const link = `${(this.alerts.portalUrl ?? '').replace(/\/+$/, '')}/invite?token=${token}`;
    try {
      await this.alerts.mailer.send(smtp, { to: [b.email], ...inviteMessage(meta.shop, meta.inviter, b.role, link, meta.locale) });
    } catch (e) {
      this.log.warn(`Gửi thư mời lỗi: ${e instanceof Error ? e.message : e}`);
      // Thư không đi thì lời mời vô dụng: hủy để chủ shop mời lại.
      await this.db.withContext({ merchantId: a.merchantId }, (c) => c.query('UPDATE merchant_invites SET revoked_at = now() WHERE id = $1', [id]));
      throw new ApiError(HttpStatus.BAD_GATEWAY, 'MAIL_FAILED', 'Chưa gửi được thư mời. Vui lòng thử lại sau ít phút.');
    }
    return { id, email: b.email, role: b.role, expiresAt };
  }

  revokeInvite(a: AuthContext, id: string, ip: string) {
    return this.db.withContext({ merchantId: a.merchantId, userId: a.userId }, async (c) => {
      const r = await c.query(
        `UPDATE merchant_invites SET revoked_at = $3 WHERE id = $1 AND merchant_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL
           AND ($4 OR role = 'STAFF')
         RETURNING email, role`,
        [id, a.merchantId, this.now(), a.role === 'OWNER'],
      );
      if (!r.rowCount) throw new ApiError(HttpStatus.NOT_FOUND, 'INVITE_NOT_FOUND', 'Không tìm thấy lời mời đang chờ');
      await this.event(c, a, 'invite_revoked', { email: r.rows[0].email, role: r.rows[0].role, ip });
      return { ok: true };
    });
  }

  /** Chỉ OWNER (kiểm ở route). Không hạ vai trò OWNER cuối cùng. */
  changeRole(a: AuthContext, userId: string, body: unknown, ip: string) {
    const { role } = parse(RoleBody, body);
    return this.db.withContext({ merchantId: a.merchantId, userId: a.userId }, async (c) => {
      const rows = await this.lockMembers(c, a.merchantId!);
      // Quyền đọc từ dòng đã khóa, không từ lúc xác thực: có thể đã bị hạ hoặc gỡ trong lúc chờ khóa (S221).
      if (rows.find((r) => r.user_id === a.userId)?.role !== 'OWNER') throw forbidden('Chỉ chủ cửa hàng (OWNER) đổi được vai trò');
      const target = rows.find((r) => r.user_id === userId);
      if (!target) throw new ApiError(HttpStatus.NOT_FOUND, 'MEMBER_NOT_FOUND', 'Không tìm thấy thành viên');
      if (target.role === role) return { userId, role };
      if (target.role === 'OWNER' && rows.filter((r) => r.role === 'OWNER').length === 1) throw lastOwner();
      await c.query('UPDATE merchant_members SET role = $3 WHERE merchant_id = $1 AND user_id = $2', [a.merchantId, userId, role]);
      await this.event(c, a, 'member_role_changed', { targetUserId: userId, role, ip });
      return { userId, role };
    });
  }

  /** OWNER gỡ mọi người, ADMIN gỡ STAFF, ai cũng tự rời được. Không gỡ OWNER cuối cùng. */
  remove(a: AuthContext, userId: string, ip: string) {
    return this.db.withContext({ merchantId: a.merchantId, userId: a.userId }, async (c) => {
      const rows = await this.lockMembers(c, a.merchantId!);
      // Quyền đọc từ dòng đã khóa, không từ lúc xác thực (S221). Không còn là thành viên thì không thao tác được.
      const actor = rows.find((r) => r.user_id === a.userId);
      if (!actor) throw forbidden('Bạn không còn là thành viên của cửa hàng này');
      const target = rows.find((r) => r.user_id === userId);
      if (!target) throw new ApiError(HttpStatus.NOT_FOUND, 'MEMBER_NOT_FOUND', 'Không tìm thấy thành viên');
      const allowed = userId === a.userId || actor.role === 'OWNER' || (actor.role === 'ADMIN' && target.role === 'STAFF');
      if (!allowed) throw forbidden('Vai trò của bạn không gỡ được thành viên này');
      if (target.role === 'OWNER' && rows.filter((r) => r.role === 'OWNER').length === 1) throw lastOwner();
      await c.query('DELETE FROM merchant_members WHERE merchant_id = $1 AND user_id = $2', [a.merchantId, userId]);
      await this.event(c, a, 'member_removed', { targetUserId: userId, role: target.role, ip });
      return { ok: true };
    });
  }

  /** Nhật ký thành viên của shop (OWNER, ADMIN). */
  events(merchantId: string) {
    return this.db.withContext({ merchantId }, async (c) => {
      const r = await c.query(
        `SELECT e.action, e.created_at AS "createdAt", e.role, e.target_email AS "targetEmail",
                actor.name AS "actorName", target.name AS "targetName"
         FROM security_events e
         LEFT JOIN users actor ON actor.id = e.user_id
         LEFT JOIN users target ON target.id = e.target_user_id
         WHERE e.merchant_id = $1 ORDER BY e.created_at DESC LIMIT 50`,
        [merchantId],
      );
      return r.rows;
    });
  }

  /** Tra lời mời còn hiệu lực theo mã (chưa biết shop: dùng hàm SECURITY DEFINER). */
  async findInvite(token: string, ip: string): Promise<PendingInvite> {
    this.tokenIp.hit(ip);
    const t = parse(InviteToken, token);
    const r = await this.db.pool.query('SELECT * FROM invite_by_token($1)', [sha256(t)]);
    const i = r.rows[0];
    if (!i || i.accepted_at || i.revoked_at || new Date(i.expires_at) <= this.now()) throw invalidInvite();
    return { id: i.id, merchant_id: i.merchant_id, merchant_name: i.merchant_name, email: i.email, role: i.role };
  }

  /** Xem lời mời trước khi đăng nhập. `hasAccount` để Portal chọn đăng nhập hay đăng ký. */
  async preview(body: unknown, ip: string) {
    const { token } = parse(TokenBody, body);
    const i = await this.findInvite(token, ip);
    const u = await this.db.pool.query('SELECT 1 FROM users WHERE email = $1', [i.email]);
    return { shopName: i.merchant_name, email: i.email, role: i.role, hasAccount: (u.rowCount ?? 0) > 0 };
  }

  /** Người đã đăng nhập nhận lời mời: email tài khoản phải trùng email được mời. */
  async accept(userId: string, body: unknown, ip: string) {
    const { token } = parse(TokenBody, body);
    const i = await this.findInvite(token, ip);
    const email = (await this.db.pool.query('SELECT email FROM users WHERE id = $1', [userId])).rows[0]?.email;
    if (email !== i.email) {
      throw new ApiError(HttpStatus.FORBIDDEN, 'INVITE_EMAIL_MISMATCH', `Lời mời gửi tới ${i.email}. Đăng xuất rồi đăng nhập bằng email đó để nhận lời mời.`);
    }
    return this.db.withContext({ merchantId: i.merchant_id, userId }, (c) => this.acceptInTx(c, i, userId, ip));
  }

  /** Dùng chung cho nhận lời mời và đăng ký kèm lời mời. Chạy trong ngữ cảnh RLS của shop được mời. */
  async acceptInTx(c: PoolClient, i: PendingInvite, userId: string, ip: string) {
    const user = await lockUser(c, userId);
    if (!user || user.disabled_at) throw new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_SESSION', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    const r = await c.query(
      `UPDATE merchant_invites SET accepted_at = $2, accepted_by = $3
       WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2 RETURNING role`,
      [i.id, this.now(), userId],
    );
    if (!r.rowCount) throw invalidInvite();
    const exists = await c.query('SELECT role FROM merchant_members WHERE merchant_id = $1 AND user_id = $2', [i.merchant_id, userId]);
    if (!exists.rowCount) {
      await c.query('INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, $3)', [i.merchant_id, userId, i.role]);
    }
    // Mở được liên kết trong thư = sở hữu email này.
    await c.query('UPDATE users SET email_verified_at = coalesce(email_verified_at, $2) WHERE id = $1', [userId, this.now()]);
    await this.event(c, { userId, merchantId: i.merchant_id }, 'invite_accepted', { email: i.email, role: i.role, ip });
    const app = await c.query(`SELECT id FROM apps WHERE merchant_id = $1 AND kind = 'miniapp'`, [i.merchant_id]);
    return { id: i.merchant_id, name: i.merchant_name, role: (exists.rows[0]?.role ?? i.role) as Role, appId: (app.rows[0]?.id ?? null) as string | null };
  }

  private async lockMembers(c: PoolClient, merchantId: string): Promise<{ user_id: string; role: Role }[]> {
    const r = await c.query('SELECT user_id, role FROM merchant_members WHERE merchant_id = $1 FOR UPDATE', [merchantId]);
    return r.rows;
  }

  private event(
    c: PoolClient,
    a: Pick<AuthContext, 'userId' | 'merchantId'>,
    action: string,
    d: { email?: string; targetUserId?: string; role?: string; ip: string },
  ) {
    return c.query(
      'INSERT INTO security_events (user_id, merchant_id, action, target_user_id, target_email, role, ip) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [a.userId, a.merchantId, action, d.targetUserId ?? null, d.email ?? null, d.role ?? null, d.ip.slice(0, 64)],
    );
  }
}
