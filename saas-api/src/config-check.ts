/**
 * Kiểm cấu hình lúc khởi động (T3). Production: lỗi thì dừng ngay, không chạy với cấu hình nửa vời.
 * Hàm thuần để kiểm thử được; config.ts gọi với giá trị đọc từ biến môi trường.
 */

import { isIP } from 'node:net';

export interface ConfigForCheck {
  isProd: boolean;
  port: number;
  databaseUrl: string;
  databaseAdminUrl: string;
  jwtSecret: string;
  secretKey: string;
  alertIntervalMs: number;
  paymentCheckIntervalMs: number;
  serverIps?: string[];
  sepayIntervalMs?: number;
  portalUrl: string;
  adminUrl?: string | null;
  publicBaseUrl: string;
  corsOrigins: string[];
  platformSmtp: unknown;
  platformBank: unknown;
  rawMailLog?: string;
  rawZaloPay?: string;
  rawMoMo?: string;
  rawZaloCheckout?: string;
  /** Biến môi trường gốc, để bắt lỗi đặt thiếu một nửa cặp khóa Google/Facebook. */
  rawOauth?: Record<string, string | undefined>;
}

/** Giá trị lạ coi như tắt; `checkConfig` báo lỗi riêng. */
export function parseGatewayEnv(raw: string | undefined, isProd: boolean): 'sandbox' | 'production' | null {
  const v = raw || (isProd ? 'off' : 'sandbox');
  return v === 'sandbox' || v === 'production' ? v : null;
}

const gatewayEnvs = (c: ConfigForCheck) => [['ZALOPAY', c.rawZaloPay, 'ZaloPay'], ['MOMO', c.rawMoMo, 'MoMo']] as const;

/** Giá trị mặc định chỉ dành cho local (trùng .env.example); thấy ở production là quên đặt. */
export const LOCAL_ONLY_SECRETS = ['local-dev-only-jwt-secret-not-for-production', 'local-dev-only-secret-box-key-not-for-production'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isLocalHost = (h: string) => h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '::1' || h === '[::1]';

function httpsUrl(name: string, v: string, errors: string[]) {
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    errors.push(`${name} không phải URL hợp lệ`);
    return;
  }
  if (u.protocol !== 'https:') errors.push(`${name} phải dùng https:// ở production`);
  if (isLocalHost(u.hostname)) errors.push(`${name} không được trỏ về máy local ở production`);
}

function dbUser(v: string): string | null {
  try {
    return decodeURIComponent(new URL(v).username) || null;
  } catch {
    return null;
  }
}

export function checkConfig(c: ConfigForCheck): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!Number.isInteger(c.port) || c.port < 1 || c.port > 65535) errors.push('PORT không hợp lệ');
  if (!Number.isFinite(c.alertIntervalMs) || c.alertIntervalMs < 0) errors.push('ALERT_INTERVAL_MS không hợp lệ');
  if (c.serverIps?.some(ip => !isIP(ip) || ip.includes('%'))) errors.push('SERVER_PUBLIC_IP không hợp lệ');
  if (c.sepayIntervalMs !== undefined && (!Number.isSafeInteger(c.sepayIntervalMs) || c.sepayIntervalMs < 0 || c.sepayIntervalMs > 2147483647))
    errors.push('SEPAY_CHECK_INTERVAL_MS không hợp lệ');
  if (!Number.isFinite(c.paymentCheckIntervalMs) || c.paymentCheckIntervalMs < 0) errors.push('PAYMENT_CHECK_INTERVAL_MS không hợp lệ');
  if (c.jwtSecret.length < 32) errors.push('JWT_SECRET phải dài ít nhất 32 ký tự');
  if (c.secretKey.length < 32) errors.push('SECRET_KEY phải dài ít nhất 32 ký tự');
  if (c.jwtSecret === c.secretKey) errors.push('JWT_SECRET và SECRET_KEY phải khác nhau');
  for (const [name, url] of [['DATABASE_URL', c.databaseUrl], ['DATABASE_ADMIN_URL', c.databaseAdminUrl]] as const) {
    // API chạy không có quyền quản trị DB nên biến này được trống.
    if (name === 'DATABASE_ADMIN_URL' && !url) continue;
    if (!/^postgres(ql)?:\/\//.test(url)) errors.push(`${name} phải là URL postgres://`);
  }
  for (const [id, secret] of [['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET']] as const) {
    if (!!c.rawOauth?.[id] !== !!c.rawOauth?.[secret]) errors.push(`${id} và ${secret} phải đặt cùng nhau (hoặc bỏ trống cả hai)`);
  }
  for (const [name, raw] of [...gatewayEnvs(c), ['ZALO_CHECKOUT', c.rawZaloCheckout] as const]) if (raw && !['off', 'sandbox', 'production'].includes(raw)) errors.push(`${name}_ENV phải là off, sandbox hoặc production`);
  if (!c.isProd) return { errors, warnings };

  if (LOCAL_ONLY_SECRETS.includes(c.jwtSecret)) errors.push('JWT_SECRET đang là giá trị mẫu local');
  if (LOCAL_ONLY_SECRETS.includes(c.secretKey)) errors.push('SECRET_KEY đang là giá trị mẫu local');
  const appUser = dbUser(c.databaseUrl);
  if (!appUser) errors.push('DATABASE_URL thiếu tên role ứng dụng');
  else if (appUser === dbUser(c.databaseAdminUrl)) errors.push('DATABASE_URL phải dùng role ứng dụng (không BYPASSRLS), khác role quản trị ở DATABASE_ADMIN_URL');
  httpsUrl('PUBLIC_BASE_URL', c.publicBaseUrl, errors);
  httpsUrl('PORTAL_URL', c.portalUrl, errors);
  if (c.adminUrl) httpsUrl('ADMIN_URL', c.adminUrl, errors);
  if (!c.corsOrigins.length) warnings.push('CORS_ORIGINS trống: runtime Mini App trên trình duyệt không gọi được API');
  for (const o of c.corsOrigins) {
    if (o !== 'zbrowser://h5.zdn.vn') httpsUrl(`CORS_ORIGINS (${o})`, o, errors);
  }
  const smtp = c.platformSmtp as { user?: string; fromAddress?: string } | null;
  if (smtp && !EMAIL.test(smtp.fromAddress || smtp.user || '')) {
    errors.push('Địa chỉ gửi thư hệ thống không hợp lệ: đặt PLATFORM_SMTP_FROM (ví dụ no-reply@tên-miền) khi PLATFORM_SMTP_USER không phải email');
  }
  if (smtp?.user && /@smtp-brevo\.com$/i.test(smtp.user) && !smtp.fromAddress) {
    errors.push('Brevo: PLATFORM_SMTP_USER là tên đăng nhập, không gửi được; đặt PLATFORM_SMTP_FROM bằng địa chỉ thuộc tên miền đã xác thực');
  }
  if (!c.platformSmtp) warnings.push('Chưa đặt PLATFORM_SMTP_*: không gửi được thư quên mật khẩu, xác minh email, nhắc gia hạn');
  if (!c.platformBank) warnings.push('Chưa đặt PLATFORM_BANK_*: chỉ mở nạp Credit nếu đã cấu hình trong quản trị');
  for (const [name, raw, label] of gatewayEnvs(c)) if (raw === 'sandbox') warnings.push(`${name}_ENV=sandbox: khách trả qua ${label} bằng tiền thử, cửa hàng không nhận được tiền thật`);
  if (c.rawZaloCheckout === 'sandbox') warnings.push('ZALO_CHECKOUT_ENV=sandbox: chỉ quản trị và người thử của Mini App xác nhận được đơn trong Zalo');
  if (c.paymentCheckIntervalMs < 1000 && c.rawZaloCheckout && c.rawZaloCheckout !== 'off') warnings.push('PAYMENT_CHECK_INTERVAL_MS dưới 1000: không báo lại Zalo kết quả đơn hàng');
  if (c.paymentCheckIntervalMs < 1000 && gatewayEnvs(c).some(([, raw]) => raw === 'sandbox' || raw === 'production')) warnings.push('PAYMENT_CHECK_INTERVAL_MS dưới 1000: tắt việc hỏi lại cổng, đơn không được ghi nhận nếu lời báo tiền không tới');
  if (c.rawMailLog === '1') warnings.push('MAIL_LOG=1 bị bỏ qua ở production');
  return { errors, warnings };
}
