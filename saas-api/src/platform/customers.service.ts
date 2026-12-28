import { FEATURES, type FeatureDecisions, type FeatureKey, type PlatformFeatures } from '@saas/schema';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service';
import { AccountService } from '../auth/account.service';
import type { AlertOptions } from '../alerts/alerts.service';
import { ALERT_OPTIONS } from '../tokens';
import { MAIL, type UserLocale } from '../common/mail-text';
import { PlatformAccessService } from './platform-access.service';
import { OtpInput, parse } from '../auth/two-factor.service';
import { ApiError, badRequest, notFound } from '../common/errors';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';
import { forbidden, type PlatformContext } from './platform-admin.guard';

const Reason = z.object({ reason: z.string().trim().min(1).max(300) }).strict();
const Password = Reason.extend({ password: z.string().min(1).max(128) });
const FeatureInput = Password.extend({ enabled: z.boolean().nullable(), expiresAt: z.iso.datetime({ offset: true }).nullable().optional() });
const invalidExpiry = () => badRequest('Chọn thời điểm hết hạn trong tương lai.');

function decisions(rows: Partial<FeatureDecisions> | null): FeatureDecisions {
  const result = {} as FeatureDecisions;
  for (const key of Object.keys(FEATURES) as FeatureKey[]) {
    const item = rows?.[key];
    result[key] = item
      ? { ...item, expiresAt: item.expiresAt ? new Date(item.expiresAt).toISOString() : null }
      : { enabled: FEATURES[key], source: 'default', expiresAt: null };
  }
  return result;
}

const Note = z.object({ body: z.string().trim().min(1).max(500), clientRef: z.uuid() }).strict();
const Rename = Reason.extend({ name: z.string().trim().min(1).max(120) });
const WithEmail = Password.extend({ email: z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254)) });

function customerError(e: { code?: string; message: string }): never {
  if (e.code === '42501') throw forbidden();
  if (e.code === 'P0002') throw notFound();
  if (e.code === 'PA008') throw invalidExpiry();
  if (e.code === 'PA001') throw new ApiError(HttpStatus.CONFLICT, 'STAFF_PROTECTED', e.message);
  if (e.code === 'PA003')
    throw new ApiError(HttpStatus.CONFLICT, 'ALREADY_IN_STATE', 'Trạng thái đã thay đổi. Tải lại trang để kiểm tra.');
  if (e.code === 'PA004') throw new ApiError(HttpStatus.CONFLICT, 'EMAIL_VERIFIED', 'Email đã xác minh, không sửa hộ được');
  if (e.code === 'PA005') throw new ApiError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email đã được đăng ký');
  if (e.code === 'PA006') throw badRequest('Email xác nhận không khớp với email của member');
  if (e.code === 'PA007') throw new ApiError(HttpStatus.CONFLICT, 'MEMBER_HAS_DATA', e.message);
  throw e;
}

@Injectable()
export class PlatformCustomersService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly media: MediaService,
    private readonly access: PlatformAccessService,
    @Inject(ALERT_OPTIONS) private readonly alerts: AlertOptions,
  ) {}

  features(a: PlatformContext, target: 'shop' | 'user', id: string): Promise<PlatformFeatures> {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const { rows } = await c.query('SELECT * FROM platform_features($1,$2)', target === 'shop' ? [id,null] : [null,id]);
      const shops = rows.map(r => ({ id: r.id, name: r.name, features: decisions(r.decisions) }));
      if (target === 'shop') return { features: shops[0]!.features, shops: [] };
      const grants = await c.query(`SELECT feature,enabled,expires_at FROM feature_grants
        WHERE user_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`, [id]);
      const features = decisions(Object.fromEntries(grants.rows.map(r => [r.feature,
        { enabled: r.enabled, expiresAt: r.expires_at, source: 'user' }])));
      return { features, shops };
    }).catch(customerError);
  }

  async setFeature(a: PlatformContext, target: 'shop' | 'user', id: string, key: string, body: unknown) {
    if (!Object.hasOwn(FEATURES,key)) throw notFound();
    const input = parse(FeatureInput,body);
    if (input.expiresAt && Date.parse(input.expiresAt) <= Date.now()) throw invalidExpiry();
    await this.auth.confirmPassword(a.userId, input.password);
    await this.db.withPlatform(a.userId, a.ip, async (c) => {
      await c.query('SELECT platform_set_feature($1,$2,$3,$4,$5,$6)', [
        target === 'shop' ? id : null, target === 'user' ? id : null, key, input.enabled, input.expiresAt ?? null, input.reason,
      ]);
    }).catch(customerError);
    return { ok: true };
  }

  async change(a: PlatformContext, id: string, action: 'lock' | 'unlock' | 'suspend' | 'resume', body: unknown) {
    const input = action === 'lock' || action === 'suspend' ? parse(Password, body) : parse(Reason, body);
    if ('password' in input && typeof input.password === 'string')
      await this.auth.confirmPassword(a.userId, input.password);
    const sql = {
      lock: 'SELECT platform_lock_user($1,$2)',
      unlock: 'SELECT platform_unlock_user($1,$2)',
      suspend: 'SELECT platform_suspend_shop($1,$2)',
      resume: 'SELECT platform_resume_shop($1,$2)',
    }[action];
    const owners = await this.db
      .withPlatform(a.userId, a.ip, async (c) => {
        await c.query(sql, [id, input.reason]);
        if (action === 'lock' || action === 'unlock') return null;
        return (
          await c.query<{ name: string; email: string; locale: UserLocale }>(
            `SELECT m.name,u.email,u.locale
        FROM merchants m JOIN merchant_members mm ON mm.merchant_id=m.id JOIN users u ON u.id=mm.user_id
        WHERE m.id=$1 AND mm.role='OWNER'`,
            [id],
          )
        ).rows;
      })
      .catch(customerError);
    if (!owners) return { ok: true };
    const sent = await Promise.all(
      owners.map((u) => this.notify(u.email, MAIL[u.locale].shopStatus(u.name, action === 'suspend', input.reason))),
    );
    return { ok: true, mailSent: sent.length > 0 && sent.every(Boolean) };
  }

  async mail(a: PlatformContext, id: string, kind: 'verify_email' | 'reset_password', body: unknown) {
    const { reason } = parse(Reason, body);
    const action = kind === 'verify_email' ? 'user.resend_verification' : 'user.send_password_reset';
    const email = await this.db
      .withPlatform(a.userId, a.ip, async (c) => {
        await c.query("SELECT platform_note($1,'user',$2,$3)", [action, id, reason]);
        const user = (await c.query('SELECT email, email_verified_at FROM users WHERE id=$1', [id])).rows[0];
        if (kind === 'verify_email' && user.email_verified_at) throw customerError({ code: 'PA003', message: '' });
        return user.email;
      })
      .catch(customerError);
    await this.account.supportMail(id, email, kind);
    return { ok: true };
  }

  async revoke(a: PlatformContext, id: string, body: unknown) {
    const { reason } = parse(Reason, body);
    await this.db
      .withPlatform(a.userId, a.ip, (c) => c.query('SELECT platform_revoke_sessions($1,$2)', [id, reason]))
      .catch(customerError);
    return { ok: true };
  }

  async deleteMember(a: PlatformContext, id: string, body: unknown) {
    const input = parse(WithEmail.extend({ otp: OtpInput.optional() }), body);
    const shops = await this.access.confirmed(a, input, () =>
      this.db.withPlatform(a.userId, a.ip, async (c) => {
        const result = await c.query<{ shops: string[] }>('SELECT platform_delete_member($1,$2,$3) AS shops', [
          id, input.email, input.reason,
        ]);
        return result.rows[0]!.shops;
      }).catch(customerError),
    );
    for (const shop of shops) {
      void this.media.discard(shop).catch((e) => Logger.warn(`Chưa dọn được ảnh cửa hàng ${shop}: ${e}`, PlatformCustomersService.name));
    }
    return { ok: true };
  }

  async reset(a: PlatformContext, id: string, body: unknown) {
    const input = parse(Password.extend({ otp: OtpInput.optional() }), body);
    const user = await this.access.confirmed(a, input, () =>
      this.db
        .withPlatform(a.userId, a.ip, async (c) => {
          await c.query('SELECT platform_reset_2fa($1,$2)', [id, input.reason]);
          return (
            await c.query<{ email: string; locale: UserLocale }>('SELECT email, locale FROM users WHERE id=$1', [id])
          ).rows[0]!;
        })
        .catch(customerError),
    );
    return { ok: true, mailSent: await this.notify(user.email, MAIL[user.locale].supportReset) };
  }

  async addNote(a: PlatformContext, id: string, body: unknown) {
    const note = parse(Note, body);
    await this.write(a, 'SELECT platform_add_note($1,$2,$3)', [id, note.body, note.clientRef]);
    return { ok: true };
  }

  async rename(a: PlatformContext, id: string, body: unknown) {
    const input = parse(Rename, body);
    await this.write(a, 'SELECT platform_rename_user($1,$2,$3)', [id, input.name, input.reason]);
    return { ok: true };
  }

  async requestEmail(a: PlatformContext, id: string, body: unknown) {
    const input = parse(WithEmail, body);
    await this.auth.confirmPassword(a.userId, input.password);
    this.account.reserveMail(input.email);
    await this.write(a, 'SELECT platform_request_email($1,$2,$3)', [id, input.email, input.reason]);
    // Đề nghị đã lưu: thư lỗi thì màn hình báo và cho gửi lại.
    const mailSent = await this.account.sendReserved(id, input.email, 'change_email').then(
      () => true,
      () => false,
    );
    return { ok: true, mailSent };
  }

  async resendEmail(a: PlatformContext, id: string, body: unknown) {
    const { reason } = parse(Reason, body);
    const email = await this.write(a, 'SELECT platform_resend_email($1,$2) AS v', [id, reason]);
    await this.account.supportMail(id, email, 'change_email');
    return { ok: true };
  }

  async cancelEmail(a: PlatformContext, id: string, body: unknown) {
    const { reason } = parse(Reason, body);
    await this.write(a, 'SELECT platform_cancel_email($1,$2)', [id, reason]);
    return { ok: true };
  }

  private write(a: PlatformContext, sql: string, args: unknown[]): Promise<string> {
    return this.db
      .withPlatform(a.userId, a.ip, async (c) => (await c.query(sql, args)).rows[0]?.v)
      .catch(customerError);
  }

  private async notify(email: string, message: { subject: string; text: string }) {
    const smtp = this.alerts.platformSmtp;
    if (!smtp) return false;
    try {
      await this.alerts.mailer.send(smtp, { to: [email], ...message });
      return true;
    } catch {
      return false;
    }
  }
}
