import { join } from 'node:path';
import { parseTrustProxy } from './common/rate-limits';
import { checkConfig, parseGatewayEnv } from './config-check';

/**
 * Cấu hình từ biến môi trường. Giá trị mặc định chỉ dành cho local (giống .env.example);
 * ở production thiếu biến bắt buộc thì dừng ngay.
 */
const isProd = process.env.NODE_ENV === 'production';

/** Biến bắt buộc còn thiếu ở production: gom lại để báo một lần cùng các lỗi cấu hình khác. */
const missing: string[] = [];

function env(name: string, localDefault: string): string {
  const v = process.env[name];
  if (v) return v;
  if (isProd) {
    missing.push(name);
    return '';
  }
  return localDefault;
}

/** Đăng nhập Google/Facebook: đủ cả hai biến thì bật. Đặt thiếu một nửa thì checkConfig báo lỗi. */
const oauth = (id: string, secret: string) => (process.env[id] && process.env[secret] ? { clientId: process.env[id], clientSecret: process.env[secret] } : undefined);

export const config = {
  isProd,
  port: Number(env('PORT', '4100')),
  databaseUrl: env('DATABASE_URL', 'postgres://saas_app:saas_app_local@localhost:5432/saas_miniapp_dev'),
  // Quyền quản trị DB: chỉ migration và script quản trị cần (xem `adminUrl`). API ở production chạy không có biến này.
  databaseAdminUrl: process.env.DATABASE_ADMIN_URL || (isProd ? '' : 'postgres://localhost:5432/saas_miniapp_dev'),
  runtimeVersion: Number(env('RUNTIME_VERSION', '1')),
  // Giá trị mặc định chỉ để chạy local; production bắt buộc đặt JWT_SECRET (≥ 32 ký tự).
  jwtSecret: env('JWT_SECRET', 'local-dev-only-jwt-secret-not-for-production'),
  // Khóa mã hóa bí mật lưu trong DB (mật khẩu SMTP của shop). Đổi khóa thì shop phải nhập lại mật khẩu.
  secretKey: env('SECRET_KEY', 'local-dev-only-secret-box-key-not-for-production'),
  alertIntervalMs: Number(env('ALERT_INTERVAL_MS', '10000')),
  // Tách khỏi chu kỳ gửi thư: tắt thư báo thì vẫn phải hỏi lại tiền (S438). Không bắt buộc đặt ở production.
  serverIps: process.env.SERVER_PUBLIC_IP ? process.env.SERVER_PUBLIC_IP.split(',').map(ip => ip.trim()) : [],
  sepayIntervalMs: Number(process.env.SEPAY_CHECK_INTERVAL_MS || 60000),
  paymentCheckIntervalMs: Number(process.env.PAYMENT_CHECK_INTERVAL_MS || 10000),
  portalUrl: env('PORTAL_URL', 'http://localhost:3200'),
  adminUrl: process.env.ADMIN_URL || null,
  oauthProviders: {
    google: oauth('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'),
    facebook: oauth('FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'),
  },
  // Chỉ local: MAIL_LOG=1 thì in thư ra màn hình thay vì gửi.
  mailLog: !isProd && process.env.MAIL_LOG === '1',
  // SMTP của nền tảng cho thư hệ thống (nhắc gia hạn). Không đặt host = tắt; MAIL_LOG=1 thì in ra màn hình.
  platformSmtp: process.env.PLATFORM_SMTP_HOST
    ? {
        host: process.env.PLATFORM_SMTP_HOST,
        port: (Number(process.env.PLATFORM_SMTP_PORT ?? 465) === 587 ? 587 : 465) as 465 | 587,
        user: env('PLATFORM_SMTP_USER', ''),
        password: env('PLATFORM_SMTP_PASSWORD', ''),
        fromName: process.env.PLATFORM_SMTP_FROM_NAME ?? 'Mini App Portal',
        fromAddress: process.env.PLATFORM_SMTP_FROM || undefined,
      }
    : !isProd && process.env.MAIL_LOG === '1'
      ? { host: 'log.local', port: 465 as const, user: 'no-reply@log.local', password: '', fromName: 'Mini App Portal' }
      : null,
  // Tài khoản ngân hàng của nền tảng nhận nạp ví Credit (8.1) và khóa webhook SePay của tài khoản đó.
  // Production bắt buộc đặt đủ 4 biến nếu muốn mở nạp; local dùng tài khoản demo (không có tiền thật đi vào).
  platformBank: process.env.PLATFORM_BANK_ACCOUNT
    ? {
        bankCode: env('PLATFORM_BANK_CODE', ''),
        accountNumber: process.env.PLATFORM_BANK_ACCOUNT,
        ...(process.env.PLATFORM_BANK_VA ? { vaNumber: process.env.PLATFORM_BANK_VA } : {}),
        accountName: env('PLATFORM_BANK_NAME', ''),
        webhookKey: env('PLATFORM_SEPAY_KEY', ''),
      }
    : isProd
      ? null
      : { bankCode: 'MBBank', accountNumber: '0000000000', accountName: 'NEN TANG MINI APP DEMO', webhookKey: 'local-dev-platform-sepay-key' },
  // Bán gói trả phí (S512). Chỉ '1' mới mở, và chỉ có tác dụng sau khi đã chạy lệnh plans-open.
  plansOnSale: process.env.PLATFORM_PLANS_ON_SALE === '1',
  // Môi trường cổng thanh toán cho mọi cửa hàng: production, sandbox hoặc off. Production không đặt = off, để không lỡ mở khi chưa thử.
  zalopayEnv: parseGatewayEnv(process.env.ZALOPAY_ENV, isProd),
  momoEnv: parseGatewayEnv(process.env.MOMO_ENV, isProd),
  // Checkout SDK của app chung; không đặt = off ở mọi nơi, vì còn phải nhập khóa mới chạy được.
  zaloCheckoutEnv: parseGatewayEnv(process.env.ZALO_CHECKOUT_ENV, true),
  // Nơi lưu ảnh tải lên và địa chỉ công khai của API (dùng để dựng URL ảnh).
  mediaDir: env('MEDIA_DIR', join(__dirname, '..', '.data', 'media')),
  publicBaseUrl: env('PUBLIC_BASE_URL', 'http://localhost:4100'),
  // Proxy được tin để lấy IP khách (X-Forwarded-For): mặc định cùng máy và mạng nội bộ. Xem parseTrustProxy.
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  // Origin được gọi API từ trình duyệt, phân tách bằng dấu phẩy. Local: runtime Vite.
  corsOrigins: env('CORS_ORIGINS', 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

const checked = checkConfig({ ...config, rawMailLog: process.env.MAIL_LOG, rawZaloPay: process.env.ZALOPAY_ENV, rawMoMo: process.env.MOMO_ENV, rawZaloCheckout: process.env.ZALO_CHECKOUT_ENV, rawOauth: process.env });
for (const w of checked.warnings) console.warn(`Cấu hình: ${w}`);
// Thiếu biến thì các lỗi suy ra từ giá trị rỗng của chính biến đó chỉ là nhiễu: báo phần thiếu trước.
if (missing.length) checked.errors.unshift(...missing.map((n) => `Thiếu biến môi trường ${n}`));
if (checked.errors.length) throw new Error(`Cấu hình sai, dừng khởi động:\n- ${checked.errors.join('\n- ')}`);

/** Kết nối quản trị DB cho migration và script; thiếu thì dừng với câu chỉ cách chạy. */
export function adminUrl(): string {
  if (!config.databaseAdminUrl) throw new Error('Thiếu DATABASE_ADMIN_URL. Trên máy chủ chạy bằng dịch vụ migrate: docker compose run --rm --no-deps migrate <lệnh>');
  return config.databaseAdminUrl;
}
