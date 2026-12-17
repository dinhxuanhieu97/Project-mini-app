import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { TemplateSlug } from '@saas/schema';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { ApiError, badRequest } from '../common/errors';
import type { IpLimiter } from '../common/ip-limiter';
import { limiter, type RateLimits } from '../common/rate-limits';
import { DbService } from '../db/db.service';
import { ShopsService } from '../templates/shops.service';
import { ALERT_OPTIONS, AUTH_OPTIONS, OAUTH_OPTIONS, RATE_LIMITS } from '../tokens';
import { AccountService } from './account.service';
import type { AuthContext } from './auth.guard';
import { AuthService, type AuthOptions } from './auth.service';
import { OAuthClient, OAuthProviderError, PROVIDERS, PROVIDER_NAME, authorizeUrl, type ExternalProfile, type FlowSecrets, type OAuthOptions, type Provider } from './oauth-providers';
import { OtpInput, parse } from './two-factor.service';
import { lockUser } from './user-lock';

/** Thời gian ở trang của nhà cung cấp, và thời gian làm bước tiếp theo sau khi quay về. */
export const FLOW_START_MINUTES = 10;
export const FLOW_STEP_MINUTES = 15;

const ProviderInput = z.enum(PROVIDERS, { message: 'Cách đăng nhập không hợp lệ' });
const Flow = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Lượt đăng nhập không hợp lệ');
const Password = z.string().min(1).max(128);
const StartBody = z.object({ provider: ProviderInput, remember: z.boolean().optional(), next: z.string().max(200).optional() }).strict();
const LinkBody = z.object({ provider: ProviderInput, password: Password.optional() }).strict();
const CallbackBody = z.object({ provider: ProviderInput, flow: Flow, state: z.string().min(1).max(200), code: z.string().min(1).max(4096) }).strict();
const FlowBody = z.object({ flow: Flow }).strict();
const OtpBody = z.object({ flow: Flow, otp: OtpInput }).strict();
const ConfirmBody = z.object({ flow: Flow, password: Password, otp: z.union([z.literal(''), OtpInput]).optional() }).strict();
const SignupBody = z
  .object({
    flow: Flow,
    name: z.string().trim().min(1, 'Nhập tên của bạn').max(120),
    shopName: z.string().trim().min(1, 'Nhập tên cửa hàng').max(120),
    email: z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254)).optional(),
    templateSlug: TemplateSlug.optional(),
  })
  .strict();

/** Sau đăng nhập chỉ được quay lại trang tạo cửa hàng của một mẫu (giống `afterLogin` ở Portal): không thành chuyển hướng mở. */
const safeNext = (v: string | undefined) => (v && /^\/(?:kho-mau|mau)\/[a-z0-9-]{1,40}\/tao$/.test(v) ? v : null);

const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');
const derive = (flow: string, label: string) => createHmac('sha256', flow).update(label).digest('base64url');
/** `state`, `nonce`, PKCE suy ra từ mã trong cookie của trình duyệt đã bắt đầu, nên DB không giữ bí mật nào dùng lại được. */
const secretsOf = (flow: string): FlowSecrets => ({ state: derive(flow, 'state'), nonce: derive(flow, 'nonce'), verifier: derive(flow, 'pkce') });

const expired = () => new ApiError(HttpStatus.BAD_REQUEST, 'OAUTH_EXPIRED', 'Lượt đăng nhập này đã hết hạn hoặc đã dùng. Bấm lại nút Google hoặc Facebook để thử lại.');
const disabled = (p: Provider) => new ApiError(HttpStatus.NOT_FOUND, 'PROVIDER_DISABLED', `Chưa bật đăng nhập bằng ${PROVIDER_NAME[p]}. Dùng email và mật khẩu.`);
const taken = (p: Provider) => new ApiError(HttpStatus.CONFLICT, 'IDENTITY_TAKEN', `Tài khoản ${PROVIDER_NAME[p]} này đã nối với một tài khoản Mini App Portal khác.`);
const exists = (p: Provider) =>
  new ApiError(HttpStatus.CONFLICT, 'IDENTITY_EXISTS', `Tài khoản Portal này đã nối với một tài khoản ${PROVIDER_NAME[p]} khác. Vào Cài đặt, gỡ tài khoản cũ rồi nối lại.`);
const invalidSession = () => new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_SESSION', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn');

type Stage = 'start' | 'signup' | 'password' | 'otp';
interface FlowRow {
  id: string;
  provider: Provider;
  stage: Stage | 'done';
  remember: boolean;
  next_path: string | null;
  link_user_id: string | null;
  link_session_id: string | null;
  user_id: string | null;
  subject: string | null;
  email: string | null;
  email_trusted: boolean;
  name: string | null;
}

const constraintOf = (e: unknown) => (e as { constraint?: string }).constraint;

/**
 * Đăng nhập bằng Google, Facebook (S279, BR-074).
 * Nhận diện bằng mã người dùng của nhà cung cấp, không bằng email. Email trùng chỉ tự nối khi nhà cung cấp quản lý email đó
 * VÀ chủ tài khoản Portal đã xác minh email; còn lại phải nhập mật khẩu Portal. 2FA luôn áp dụng như đăng nhập thường.
 */
@Injectable()
export class OAuthService {
  private readonly log = new Logger('OAuthService');
  private readonly startIp: IpLimiter;
  private readonly client: OAuthClient;

  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly shops: ShopsService,
    @Inject(OAUTH_OPTIONS) private readonly opts: OAuthOptions,
    @Inject(AUTH_OPTIONS) private readonly authOpts: AuthOptions,
    @Inject(ALERT_OPTIONS) private readonly alerts: AlertOptions,
    @Inject(RATE_LIMITS) limits: RateLimits,
  ) {
    this.startIp = limiter(limits.loginPerIp, 15 * 60, limits);
    this.client = new OAuthClient(opts, () => this.now());
  }

  private now(): Date {
    return this.authOpts.now?.() ?? new Date();
  }

  private after(minutes: number): Date {
    return new Date(this.now().getTime() + minutes * 60_000);
  }

  providers() {
    return { providers: PROVIDERS.filter((p) => !!this.opts.providers[p]) };
  }

  /** Bắt đầu từ trang đăng nhập. `flow` về cookie HttpOnly của trình duyệt, `url` là trang của nhà cung cấp. */
  start(body: unknown, ip: string) {
    this.startIp.hit(ip);
    const b = parse(StartBody, body);
    return this.begin(b.provider, { remember: b.remember ?? true, next: safeNext(b.next) });
  }

  /** Nối thêm từ trang Cài đặt. Có mật khẩu thì phải nhập lại: phiên bị chiếm không tự cài được cách vào lâu dài. */
  async startLink(a: AuthContext, body: unknown, ip: string) {
    this.startIp.hit(ip);
    const b = parse(LinkBody, body);
    await this.reauth(a.userId, b.password);
    const has = await this.db.pool.query('SELECT 1 FROM user_identities WHERE user_id = $1 AND provider = $2', [a.userId, b.provider]);
    if (has.rowCount) throw exists(b.provider);
    return this.begin(b.provider, { remember: true, next: null, link: a });
  }

  private async begin(p: Provider, o: { remember: boolean; next: string | null; link?: AuthContext }) {
    if (!this.opts.providers[p]) throw disabled(p);
    const flow = randomBytes(32).toString('base64url');
    // Dọn lượt dở đã hết hạn: dòng đó có thể chứa tên, email của người chưa đăng ký xong.
    await this.db.pool.query('DELETE FROM oauth_flows WHERE expires_at < $1', [this.now()]);
    await this.db.pool.query(
      `INSERT INTO oauth_flows (id, flow_hash, provider, remember, next_path, link_user_id, link_session_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [uuidv7(), sha256(flow), p, o.remember, o.next, o.link?.userId ?? null, o.link?.sessionId ?? null, this.after(FLOW_START_MINUTES)],
    );
    return { url: authorizeUrl(this.opts, p, secretsOf(flow)), flow };
  }

  /** Nhà cung cấp đưa người dùng quay về. Mã `state` phải khớp cookie của trình duyệt; mỗi lượt chỉ đổi mã một lần. */
  async callback(body: unknown, userAgent: string | undefined, ip: string) {
    this.startIp.hit(ip);
    const b = parse(CallbackBody, body);
    const secrets = secretsOf(b.flow);
    const given = Buffer.from(b.state);
    const want = Buffer.from(secrets.state);
    if (given.length !== want.length || !timingSafeEqual(given, want)) throw expired();
    const r = await this.db.pool.query<FlowRow>(
      `UPDATE oauth_flows SET stage = 'done' WHERE flow_hash = $1 AND provider = $2 AND stage = 'start' AND expires_at > $3 RETURNING *`,
      [sha256(b.flow), b.provider, this.now()],
    );
    const f = r.rows[0];
    if (!f || !this.opts.providers[b.provider]) throw expired();
    let p: ExternalProfile;
    try {
      p = await this.client.profile(b.provider, b.code, secrets);
    } catch (e) {
      if (!(e instanceof OAuthProviderError)) throw e;
      this.log.warn(`Đăng nhập ${b.provider} lỗi: ${e.message}`);
      throw new ApiError(HttpStatus.BAD_GATEWAY, 'OAUTH_FAILED', `Chưa đăng nhập được bằng ${PROVIDER_NAME[b.provider]}. Thử lại hoặc dùng email và mật khẩu.`);
    }
    if (f.link_user_id) return this.finishLink(f, p, ip);

    const known = (await this.db.pool.query('SELECT user_id FROM user_identities WHERE provider = $1 AND subject = $2', [b.provider, p.subject])).rows[0];
    let userId: string | undefined = known?.user_id;
    if (!userId && p.email) {
      const u = (await this.db.pool.query('SELECT id, email_verified_at FROM users WHERE email = $1', [p.email])).rows[0];
      if (u && !(p.emailTrusted && u.email_verified_at)) return this.step(f, p, 'password');
      userId = u?.id;
    }
    if (!userId) return this.step(f, p, 'signup');
    const full = { ...f, subject: p.subject, email: p.email, email_trusted: p.emailTrusted, name: p.name };
    return (await this.enter(full, userId, false, userAgent, ip)) ?? this.step(f, p, 'otp', userId);
  }

  private async step(f: FlowRow, p: ExternalProfile, stage: Exclude<Stage, 'start'>, userId: string | null = null) {
    await this.db.pool.query(
      `UPDATE oauth_flows SET stage = $2, user_id = $3, subject = $4, email = $5, email_trusted = $6, name = $7, expires_at = $8 WHERE id = $1`,
      [f.id, stage, userId, p.subject, p.email, p.emailTrusted, p.name, this.after(FLOW_STEP_MINUTES)],
    );
    return { status: stage };
  }

  private async load(flow: string, stage?: Stage): Promise<FlowRow> {
    const r = await this.db.pool.query<FlowRow>(`SELECT * FROM oauth_flows WHERE flow_hash = $1 AND expires_at > $2`, [sha256(flow), this.now()]);
    const f = r.rows[0];
    if (!f || f.stage === 'start' || f.stage === 'done' || (stage && f.stage !== stage)) throw expired();
    return f;
  }

  /** Dùng lượt này đúng một lần; chạy trong transaction của thao tác, lỗi thì lượt vẫn còn để sửa và gửi lại. */
  private async consume(c: PoolClient, f: FlowRow, stage: Stage) {
    const r = await c.query(`UPDATE oauth_flows SET stage = 'done' WHERE id = $1 AND stage = $2 AND expires_at > $3`, [f.id, stage, this.now()]);
    if (r.rowCount !== 1) throw expired();
  }

  /** Trang "bước tiếp theo" của Portal đọc để biết phải hỏi gì. */
  async pending(body: unknown) {
    const f = await this.load(parse(FlowBody, body).flow);
    return { step: f.stage, provider: f.provider, email: f.email, name: f.name, next: f.next_path };
  }

  async otp(body: unknown, userAgent: string | undefined, ip: string) {
    const b = parse(OtpBody, body);
    const f = await this.load(b.flow, 'otp');
    await this.auth.checkOtp(f.user_id!, b.otp, ip);
    const r = await this.enter(f, f.user_id!, true, userAgent, ip);
    if (!r) throw expired();
    return r;
  }

  /**
   * Vào tài khoản `userId`; trả null nếu còn phải nhập mã 2FA. Mọi điều kiện đọc lại dưới khóa dòng `users`:
   * liên kết có thể vừa bị gỡ, email hay 2FA có thể vừa đổi trong lúc chờ nhà cung cấp hoặc chờ nhập mã.
   */
  private async enter(f: FlowRow, userId: string, otpDone: boolean, userAgent: string | undefined, ip: string) {
    const r = await this.db.withContext({ userId }, async (c) => {
      const u = await lockUser(c, userId);
      if (!u) throw expired();
      const known = (await c.query('SELECT user_id FROM user_identities WHERE provider = $1 AND subject = $2', [f.provider, f.subject])).rows[0];
      if (known ? known.user_id !== userId : !(f.email_trusted && f.email === u.email && u.email_verified_at)) throw expired();
      if (u.totp_enabled_at && !otpDone) return null;
      if (otpDone) await this.consume(c, f, 'otp');
      if (known) await c.query('UPDATE user_identities SET last_used_at = $3 WHERE provider = $1 AND subject = $2', [f.provider, f.subject, this.now()]);
      else await this.link(c, userId, f, ip);
      const tokens = await this.auth.openSession(c, userId, f.remember, userAgent);
      const name = (await c.query('SELECT name FROM users WHERE id = $1', [userId])).rows[0].name as string;
      return { linked: !known, session: { status: 'session' as const, next: f.next_path, user: { id: userId, email: u.email, name }, merchants: await this.auth.listMerchants(c, userId), ...tokens } };
    });
    if (!r) return null;
    if (r.linked) await this.notify(r.session.user.email, f.provider, 'linked');
    return r.session;
  }

  /** Email trùng tài khoản đã có nhưng chưa đủ tin để tự nối: nhập mật khẩu Portal một lần. Dùng chung mọi giới hạn của đăng nhập. */
  async confirm(body: unknown, userAgent: string | undefined, ip: string) {
    const b = parse(ConfirmBody, body);
    const f = await this.load(b.flow, 'password');
    const r = await this.auth.login({ email: f.email, password: b.password, otp: b.otp, remember: f.remember }, userAgent, ip, async (c, userId) => {
      await this.consume(c, f, 'password');
      await this.link(c, userId, f, ip);
      if (f.email_trusted) await c.query('UPDATE users SET email_verified_at = coalesce(email_verified_at, $2) WHERE id = $1', [userId, this.now()]);
    });
    await this.notify(r.user.email, f.provider, 'linked');
    return { status: 'session' as const, next: f.next_path, ...r };
  }

  /** Người mới: tạo tài khoản (chưa có mật khẩu) và cửa hàng đầu tiên trong một transaction. */
  async signup(body: unknown, userAgent: string | undefined, ip: string) {
    const b = parse(SignupBody, body);
    const f = await this.load(b.flow, 'signup');
    const email = f.email ?? b.email;
    if (!email) throw badRequest('Nhập email để nhận thư của cửa hàng', [{ path: ['email'], message: 'Nhập email của bạn' }]);
    this.auth.hitRegister(ip);
    const userId = uuidv7();
    // Chỉ tin email do chính nhà cung cấp quản lý; email tự nhập hoặc từ Facebook phải xác minh qua thư.
    const verified = f.email_trusted && !!f.email;
    const r = await this.shops
      .inNewShop(userId, async (c, merchantId) => {
        await this.consume(c, f, 'signup');
        await c.query('INSERT INTO users (id, email, name, email_verified_at) VALUES ($1, $2, $3, $4)', [userId, email, b.name, verified ? this.now() : null]);
        await this.link(c, userId, f, ip);
        const shop = await this.shops.setUpInTx(c, userId, merchantId, b.shopName, b.templateSlug);
        return { shop, tokens: await this.auth.openSession(c, userId, f.remember, userAgent) };
      })
      .catch((e) => {
        if (constraintOf(e) === 'users_email_key') {
          throw new ApiError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'Email này đã có tài khoản. Đăng nhập bằng email đó, rồi vào Cài đặt để nối thêm cách đăng nhập.');
        }
        throw e;
      });
    if (!verified) await this.account.afterRegister(userId, email);
    return { status: 'session' as const, next: f.next_path, user: { id: userId, email, name: b.name }, merchants: [r.shop], ...r.tokens };
  }

  private async finishLink(f: FlowRow, p: ExternalProfile, ip: string) {
    const userId = f.link_user_id!;
    // Đăng xuất hoặc đặt lại mật khẩu trong lúc đang ở trang nhà cung cấp thì không nối nữa.
    const email = await this.db.withContext({ userId }, async (c) => {
      const u = await lockUser(c, userId);
      const s = await c.query('SELECT 1 FROM auth_sessions WHERE family_id = (SELECT family_id FROM auth_sessions WHERE id = $1 AND user_id = $2) AND revoked_at IS NULL AND expires_at > $3', [
        f.link_session_id,
        userId,
        this.now(),
      ]);
      if (!u || !s.rowCount) throw invalidSession();
      await this.link(c, userId, { provider: f.provider, subject: p.subject, email: p.email }, ip);
      return u.email;
    });
    await this.notify(email, f.provider, 'linked');
    return { status: 'linked' as const, provider: f.provider };
  }

  private async link(c: PoolClient, userId: string, f: Pick<FlowRow, 'provider' | 'subject' | 'email'>, ip: string) {
    try {
      await c.query('INSERT INTO user_identities (id, user_id, provider, subject, email, created_at, last_used_at) VALUES ($1, $2, $3, $4, $5, $6, $6)', [
        uuidv7(),
        userId,
        f.provider,
        f.subject,
        f.email,
        this.now(),
      ]);
    } catch (e) {
      if (constraintOf(e) === 'user_identities_provider_subject_key') throw taken(f.provider);
      if (constraintOf(e) === 'user_identities_user_id_provider_key') throw exists(f.provider);
      throw e;
    }
    await this.event(c, userId, 'identity_linked', ip);
  }

  /** Các cách đăng nhập của tài khoản, cho trang Cài đặt. */
  async list(userId: string) {
    const u = (await this.db.pool.query('SELECT email, email_verified_at IS NOT NULL AS verified, password_hash IS NOT NULL AS pw FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw invalidSession();
    const rows = (await this.db.pool.query('SELECT provider, email, created_at FROM user_identities WHERE user_id = $1', [userId])).rows;
    return {
      email: u.email as string,
      emailVerified: u.verified as boolean,
      hasPassword: u.pw as boolean,
      // Nhà cung cấp đã tắt nhưng còn nối thì vẫn hiện để gỡ được.
      providers: PROVIDERS.flatMap((p) => {
        const r = rows.find((x) => x.provider === p);
        if (!r && !this.opts.providers[p]) return [];
        return [{ provider: p, linked: !!r, email: (r?.email ?? null) as string | null, linkedAt: (r?.created_at ?? null) as Date | null }];
      }),
    };
  }

  /** Gỡ một cách đăng nhập. Không gỡ được cách cuối cùng: người dùng sẽ không vào lại được. */
  async unlink(a: AuthContext, body: unknown, ip: string) {
    const b = parse(LinkBody, body);
    await this.reauth(a.userId, b.password);
    const email = await this.db.withContext({ userId: a.userId }, async (c) => {
      const u = await lockUser(c, a.userId);
      if (!u) throw invalidSession();
      const all = (await c.query('SELECT provider FROM user_identities WHERE user_id = $1', [a.userId])).rows.map((r) => r.provider as Provider);
      if (!all.includes(b.provider)) throw new ApiError(HttpStatus.NOT_FOUND, 'IDENTITY_NOT_FOUND', `Tài khoản chưa nối với ${PROVIDER_NAME[b.provider]}`);
      if (!u.password_hash && !all.some((p) => p !== b.provider && !!this.opts.providers[p])) {
        throw new ApiError(HttpStatus.CONFLICT, 'LAST_LOGIN_METHOD', `Đây là cách đăng nhập duy nhất của bạn. Đặt mật khẩu trước rồi mới gỡ ${PROVIDER_NAME[b.provider]}.`);
      }
      await c.query('DELETE FROM user_identities WHERE user_id = $1 AND provider = $2', [a.userId, b.provider]);
      await this.event(c, a.userId, 'identity_unlinked', ip);
      return u.email;
    });
    await this.notify(email, b.provider, 'unlinked');
    return { ok: true };
  }

  /** Có mật khẩu thì phải nhập đúng. Chưa có mật khẩu thì không còn gì để hỏi lại. */
  private async reauth(userId: string, password: string | undefined): Promise<void> {
    const u = (await this.db.pool.query('SELECT password_hash IS NOT NULL AS pw FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw invalidSession();
    if (!u.pw) return;
    if (!password) throw badRequest('Nhập mật khẩu để tiếp tục', [{ path: ['password'], message: 'Nhập mật khẩu Mini App Portal của bạn' }]);
    await this.auth.confirmPassword(userId, password);
  }

  private event(c: PoolClient, userId: string, action: 'identity_linked' | 'identity_unlinked', ip: string) {
    return c.query('INSERT INTO security_events (user_id, action, ip) VALUES ($1, $2, $3)', [userId, action, ip.slice(0, 64)]);
  }

  private async notify(email: string, p: Provider, kind: 'linked' | 'unlinked') {
    const smtp = this.alerts.platformSmtp;
    if (!smtp) return;
    const name = PROVIDER_NAME[p];
    const msg =
      kind === 'linked'
        ? { subject: `[Mini App Portal] Đã nối đăng nhập bằng ${name}`, text: `Tài khoản Mini App Portal của bạn vừa nối với một tài khoản ${name}. Từ nay bạn đăng nhập được bằng ${name}.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" để đổi mật khẩu ngay, rồi vào Cài đặt gỡ ${name}.` }
        : { subject: `[Mini App Portal] Đã gỡ đăng nhập bằng ${name}`, text: `Tài khoản Mini App Portal của bạn vừa gỡ ${name}. Từ nay không đăng nhập bằng ${name} được nữa.\n\nKhông phải bạn làm thì dùng "Quên mật khẩu" để đổi mật khẩu ngay.` };
    await this.alerts.mailer.send(smtp, { to: [email], ...msg }).catch((e) => this.log.warn(`Gửi thư nối tài khoản lỗi: ${e instanceof Error ? e.message : e}`));
  }
}
