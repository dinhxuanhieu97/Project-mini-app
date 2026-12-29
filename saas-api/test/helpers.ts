import type { RateLimits } from '../src/common/rate-limits';
import type { GatewayOptions } from '../src/payments/gateways.service';
import type { OAuthOptions } from '../src/auth/oauth-providers';
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import request from 'supertest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppModule, DEFAULT_AUTH, DEFAULT_MEDIA_LIMITS } from '../src/app.module';
import { configureApp } from '../src/main';
import { migrate } from '../src/db/migrate';
import { CapturingMailSender, type MailMessage, type MailSender, type SmtpConfig } from '../src/alerts/mail-sender';
import { platformAccount } from '../src/wallet/wallet.service';
import { syncPlatformSecrets } from '../src/wallet/platform-secrets';

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://saas_app:saas_app_local@localhost:5432/saas_miniapp_test';
export const TEST_DB_ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? 'postgres://localhost:5432/saas_miniapp_test';
export const TEST_JWT_SECRET = 'test-only-jwt-secret-at-least-32-chars';
export const TEST_CORS_ORIGIN = 'http://runtime.test';

if (/prod/i.test(TEST_DB_URL) || !/_test\b/.test(TEST_DB_URL)) {
  throw new Error('Test chỉ chạy trên database *_test (không dùng DB production).');
}

/** Chạy SQL bằng kết nối quản trị (bỏ qua RLS), để chèn dữ liệu mẫu. */
export async function adminSql(sql: string, params: unknown[] = []) {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

/**
 * Chờ tới khi có đủ n yêu cầu của API đang đứng đợi khóa. Trả về ngay lần đầu thấy đủ, không đọc lại:
 * máy tải nặng thì hai yêu cầu tới chậm và số đọc được dao động (S470). Test dùng hàm này cần thời hạn dài hơn 10 giây.
 */
export async function waitForLocked(n: number) {
  const until = Date.now() + 10_000;
  let seen = 0;
  while (Date.now() < until) {
    seen = (await adminSql("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND usename = 'saas_app' AND wait_event_type = 'Lock'")).rows[0].n;
    if (seen >= n) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Chỉ thấy ${seen}/${n} yêu cầu đang đợi khóa`);
}

/** Đồng hồ điều khiển được để test hết hạn/khóa tài khoản. */
export class TestClock {
  private offsetMs = 0;
  now = () => new Date(Date.now() + this.offsetMs);
  advance(ms: number) {
    this.offsetMs += ms;
  }
}

export const TEST_PUBLIC_URL = 'http://api.test';
export const TEST_PLATFORM_BANK = { bankCode: 'MBBank', accountNumber: '9999988888', accountName: 'NEN TANG TEST', webhookKey: 'test-platform-sepay-key' };
export const TEST_PLATFORM_SMTP = { host: 'smtp.platform.test', port: 465 as const, user: 'no-reply@platform.test', password: 'platform-secret', fromName: 'Mini App Portal' };

export const TEST_LOOSE_LIMITS: Partial<RateLimits> = { publicPerMinute: 100_000, templateImagesPerMinute: 100_000, loginPerIp: 100_000, loginFailsPerIpEmail: 100_000, registerPerIp: 100_000, mailPerIp: 100_000, mailPerEmail: 100_000, tokenPerIp: 100_000, testMailPerShop: 100_000 };

export async function createTestApp(opts: { runtimeVersion?: number; clock?: TestClock; quotaBytes?: number; orders?: { perIp?: number; perPhonePerHour?: number; wrongCodesPerIp?: number }; mailer?: MailSender; platformSmtp?: boolean; wallet?: boolean; plansOnSale?: boolean; platformBank?: { bankCode?: string; vaNumber?: string }; vatRate?: number | null; alertClock?: TestClock; bookingClock?: TestClock; limits?: Partial<RateLimits>; gateways?: Partial<GatewayOptions>; oauth?: Omit<OAuthOptions, 'portalUrl'> } = {}): Promise<NestExpressApplication> {
  await migrate(TEST_DB_ADMIN_URL);
  await syncPlatformSecrets(TEST_DB_ADMIN_URL, TEST_PLATFORM_BANK.webhookKey);
  const mod = await Test.createTestingModule({
    imports: [
      AppModule.forRoot({
        databaseUrl: TEST_DB_URL,
        runtimeVersion: opts.runtimeVersion ?? 1,
        oauth: opts.oauth,
        gateways: opts.gateways,
        orders: opts.orders,
        bookings: { perIp: 1000, now: opts.bookingClock?.now },
        alerts: { secretKey: 'test-only-secret-box-key-at-least-32-chars', portalUrl: 'http://portal.test', now: opts.alertClock?.now, ...(opts.mailer ? { mailer: opts.mailer } : {}), ...(opts.platformSmtp ? { platformSmtp: TEST_PLATFORM_SMTP } : {}) },
        auth: { ...DEFAULT_AUTH, jwtSecret: TEST_JWT_SECRET, now: opts.clock?.now },
        // Test chạy mọi request từ cùng một IP: mặc định nới rộng, test giới hạn tự đặt số nhỏ.
        limits: { ...TEST_LOOSE_LIMITS, now: opts.clock?.now, ...opts.limits },
        wallet: { account: opts.wallet === false ? null : platformAccount({ ...TEST_PLATFORM_BANK, ...opts.platformBank }), ...(opts.vatRate !== undefined ? { vatRate: opts.vatRate } : {}) },
        plansOnSale: opts.plansOnSale,
        media: {
          ...DEFAULT_MEDIA_LIMITS,
          ...(opts.quotaBytes ? { quotaBytes: opts.quotaBytes } : {}),
          dir: mkdtempSync(join(tmpdir(), 'saas-media-')),
          publicBaseUrl: TEST_PUBLIC_URL,
        },
      }),
    ],
  }).compile();
  const app = mod.createNestApplication<NestExpressApplication>();
  configureApp(app, { corsOrigins: [TEST_CORS_ORIGIN] });
  await app.init();
  return app;
}

async function admin<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: TEST_DB_ADMIN_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** Xóa sạch dữ liệu bằng kết nối quản trị (bỏ qua RLS). */
export function resetDb(): Promise<void> {
  return admin(async (c) => {
    await c.query('TRUNCATE merchants, users, auth_sessions CASCADE');
    await c.query('UPDATE platform_reminders SET last_sent_at = NULL, last_error = NULL');
    await c.query('UPDATE platform_settings SET require_2fa = false');
  });
}

/** Thêm thành viên trực tiếp (chưa có API mời thành viên). */
export function addMember(merchantId: string, userId: string, role: 'OWNER' | 'ADMIN' | 'STAFF'): Promise<void> {
  return admin(async (c) => {
    await c.query('INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, $3)', [merchantId, userId, role]);
  });
}

export function setMerchantStatus(merchantId: string, status: 'active' | 'suspended'): Promise<void> {
  return admin(async (c) => {
    await c.query('UPDATE merchants SET status = $2 WHERE id = $1', [merchantId, status]);
  });
}

/** Kết nối bằng role ứng dụng (chịu RLS) để kiểm tra trực tiếp ở tầng DB. */
export async function appRoleClient(): Promise<Client> {
  const c = new Client({ connectionString: TEST_DB_URL });
  await c.connect();
  return c;
}

export interface Shop {
  userId: string;
  merchantId: string;
  appId: string;
  accessToken: string;
  refreshToken: string;
  password: string;
  /** Email đăng nhập của chủ shop. */
  email: string;
  /** Header cho Manage API của shop này. */
  h: Record<string, string>;
}

let seq = 0;
export async function registerShop(
  http: ReturnType<typeof request>,
  shopName = 'Luna Spa',
  email = `owner${++seq}@example.com`,
  password = 'mat-khau-du-dai-1',
  /** Mặc định coi như đã mở thư xác minh (phát hành, nạp Credit cần email đã xác minh). */
  opts: { verified?: boolean } = {},
): Promise<Shop> {
  const r = await http.post('/v1/auth/register').send({ email, password, name: 'Chủ shop', shopName });
  if (r.status !== 201) throw new Error(`register ${r.status}: ${JSON.stringify(r.body)}`);
  if (opts.verified !== false) await verifyEmail(r.body.user.id);
  const m = r.body.merchants[0];
  return {
    userId: r.body.user.id,
    merchantId: m.id,
    appId: m.appId,
    accessToken: r.body.accessToken,
    refreshToken: r.body.refreshToken,
    password,
    email,
    h: { authorization: `Bearer ${r.body.accessToken}`, 'x-merchant-id': m.id },
  };
}

let txnSeq = 0;
/** SePay báo một khoản chuyển vào tài khoản nền tảng. */
export function platformTransfer(http: ReturnType<typeof request>, body: { content: string; amount: number; id?: number; accountNumber?: string; transferType?: 'in' | 'out' }) {
  return http
    .post('/v1/public/webhooks/sepay-platform')
    .set('authorization', `Apikey ${TEST_PLATFORM_BANK.webhookKey}`)
    .send({
      id: body.id ?? 900000 + ++txnSeq,
      transactionDate: '2026-12-06 10:00:00',
      accountNumber: body.accountNumber ?? TEST_PLATFORM_BANK.accountNumber,
      content: body.content,
      transferType: body.transferType ?? 'in',
      transferAmount: body.amount,
    });
}

/** Nạp Credit cho shop bằng đúng luồng chuyển khoản; trả số dư mới. */
export async function topUp(http: ReturnType<typeof request>, s: Shop, amount: number): Promise<number> {
  const w = (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body;
  await platformTransfer(http, { content: `CT ${w.topupCode} nap vi`, amount }).expect(200);
  return (await http.get('/v1/manage/wallet').set(s.h).expect(200)).body.balance;
}

/** Bắt thư như CapturingMailSender nhưng bỏ thư xác minh email gửi lúc đăng ký (T2), cho các test chỉ quan tâm thư khác. */
export class NoVerifyMailSender extends CapturingMailSender {
  override async send(config: SmtpConfig, message: MailMessage): Promise<void> {
    if (message.subject.includes('Xác minh email')) return;
    return super.send(config, message);
  }
}

/** Đánh dấu email đã xác minh trực tiếp trong DB (thay cho mở liên kết trong thư). */
export function verifyEmail(userId: string): Promise<void> {
  return admin(async (c) => {
    await c.query('UPDATE users SET email_verified_at = now() WHERE id = $1', [userId]);
  });
}

/** Gán tài khoản vào một gói cho tối đa `n` cửa hàng (S177). Gói mặc định `free` cho 1. */
export function limitShops(userId: string, n: number): Promise<void> {
  return admin(async (c) => {
    await c.query(`INSERT INTO plans (key, name, limits) VALUES ($1, 'Gói test', $2) ON CONFLICT (key) DO NOTHING`, [`test-shops-${n}`, { shops: n }]);
    await c.query('UPDATE users SET plan_key = $2 WHERE id = $1', [userId, `test-shops-${n}`]);
  });
}

export function setPlan(userId: string, planKey: string): Promise<void> {
  return admin(async (c) => {
    await c.query('UPDATE users SET plan_key = $2 WHERE id = $1', [userId, planKey]);
  });
}

/** Gói không ghi `shops`: không giới hạn số cửa hàng. */
export function unlimitedShops(userId: string): Promise<void> {
  return admin(async (c) => {
    await c.query(`INSERT INTO plans (key, name, limits) VALUES ('test-unlimited', 'Gói test', '{}') ON CONFLICT (key) DO NOTHING`);
    await c.query(`UPDATE users SET plan_key = 'test-unlimited' WHERE id = $1`, [userId]);
  });
}

/** Phát hành bản nháp hiện tại của shop, như người dùng vừa xem xong rồi bấm xuất bản. */
export async function publishDraft(http: ReturnType<typeof request>, appId: string, headers: Record<string, string>) {
  const draft = await http.get(`/v1/manage/apps/${appId}/draft`).set(headers).expect(200);
  return http.post(`/v1/manage/apps/${appId}/releases`).set(headers).send({ revision: draft.body.revision }).expect(201);
}

/** Kiểm cách chia trang chung của mọi danh sách quản trị: đủ, không trùng, vượt trang thì về trang cuối, số sai thì 400. */
export async function expectPaging(get: (query: object) => request.Test, total: number): Promise<any[]> {
  const items: any[] = [];
  const pages = Math.ceil(total / 20);
  for (let page = 1; page <= pages; page++) {
    const { body } = await get({ page, size: 20 }).expect(200);
    expect(body).toMatchObject({ page, size: 20, total });
    items.push(...body.items);
  }
  expect(items).toHaveLength(total);
  expect(new Set(items.map((i) => i.id)).size).toBe(total);
  expect((await get({}).expect(200)).body).toMatchObject({ page: 1, size: 20 });
  expect((await get({ page: 99, size: 20 }).expect(200)).body).toMatchObject({ page: pages, items: items.slice((pages - 1) * 20) });
  for (const bad of [{ page: 0 }, { page: 'x' }, { page: 1.5 }, { size: 7 }, { size: 1000 }]) await get(bad).expect(400);
  return items;
}
