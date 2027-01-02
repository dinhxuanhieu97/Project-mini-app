import { checkConfig, parseGatewayEnv, type ConfigForCheck } from './config-check';

const prod: ConfigForCheck = {
  isProd: true,
  port: 4100,
  databaseUrl: 'postgres://saas_app:x@db:5432/saas',
  databaseAdminUrl: 'postgres://postgres:y@db:5432/saas',
  jwtSecret: 'a'.repeat(40),
  secretKey: 'b'.repeat(40),
  alertIntervalMs: 10000,
  paymentCheckIntervalMs: 10000,
  portalUrl: 'https://portal.example.vn',
  publicBaseUrl: 'https://api.example.vn',
  corsOrigins: ['https://h5.zdn.vn'],
  platformSmtp: { host: 'smtp', user: 'no-reply@example.com' },
  platformBank: { accountNumber: '1' },
};

describe('checkConfig', () => {
  it('cấu hình production đầy đủ: không lỗi, không cảnh báo', () => {
    expect(checkConfig(prod)).toEqual({ errors: [], warnings: [] });
  });

  it('cho phép đúng origin zbrowser của Zalo trong CORS', () => {
    const corsOrigins = [...prod.corsOrigins, 'zbrowser://h5.zdn.vn'];
    expect(checkConfig({ ...prod, corsOrigins }).errors).toEqual([]);
  });

  it.each(['zbrowser://evil.example', 'zbrowser://h5.zdn.vn/', 'zbrowser://h5.zdn.vn.evil.example', 'http://h5.zdn.vn'])(
    'từ chối origin %s dù danh sách đã có Zalo',
    (origin) => {
      const corsOrigins = ['zbrowser://h5.zdn.vn', origin];
      expect(checkConfig({ ...prod, corsOrigins }).errors).toEqual([expect.stringContaining(`CORS_ORIGINS (${origin})`)]);
    },
  );

  it('ngoại lệ zbrowser không áp dụng cho địa chỉ API và Portal', () => {
    const url = 'zbrowser://h5.zdn.vn';
    expect(checkConfig({ ...prod, publicBaseUrl: url, portalUrl: url }).errors).toHaveLength(2);
  });

  it('API chạy được khi không có quyền quản trị DB; có đặt thì vẫn phải khác role ứng dụng', () => {
    expect(checkConfig({ ...prod, databaseAdminUrl: '' })).toEqual({ errors: [], warnings: [] });
    expect(checkConfig({ ...prod, databaseAdminUrl: 'mysql://x' }).errors).toEqual(['DATABASE_ADMIN_URL phải là URL postgres://']);
    expect(checkConfig({ ...prod, databaseAdminUrl: prod.databaseUrl }).errors).toEqual([expect.stringMatching(/^DATABASE_URL phải dùng role ứng dụng/)]);
  });

  it('tắt việc hỏi lại cổng khi cổng đang mở thì cảnh báo, cổng tắt thì thôi', () => {
    const off = { ...prod, paymentCheckIntervalMs: 0 };
    expect(checkConfig(off).warnings).toEqual([]);
    expect(checkConfig({ ...off, rawZaloPay: 'production' }).warnings).toEqual([expect.stringContaining('PAYMENT_CHECK_INTERVAL_MS')]);
    expect(checkConfig({ ...prod, paymentCheckIntervalMs: Number('abc') }).errors).toEqual(['PAYMENT_CHECK_INTERVAL_MS không hợp lệ']);
  });

  it('bắt các lỗi hay gặp khi triển khai', () => {
    const { errors } = checkConfig({
      ...prod,
      jwtSecret: 'local-dev-only-jwt-secret-not-for-production',
      secretKey: 'local-dev-only-jwt-secret-not-for-production',
      databaseUrl: 'postgres://postgres:y@db:5432/saas',
      publicBaseUrl: 'http://api.example.vn',
      portalUrl: 'https://localhost:3200',
      corsOrigins: ['http://localhost:5173'],
      port: Number('abc'),
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        'PORT không hợp lệ',
        'JWT_SECRET và SECRET_KEY phải khác nhau',
        'JWT_SECRET đang là giá trị mẫu local',
        'SECRET_KEY đang là giá trị mẫu local',
        expect.stringMatching(/^DATABASE_URL phải dùng role ứng dụng/),
        'PUBLIC_BASE_URL phải dùng https:// ở production',
        'PORTAL_URL không được trỏ về máy local ở production',
        expect.stringMatching(/^CORS_ORIGINS \(http:\/\/localhost:5173\) phải dùng https/),
      ]),
    );
  });

  it('khóa Google, Facebook phải đủ cặp, kể cả ở local', () => {
    expect(checkConfig({ ...prod, isProd: false, rawOauth: { GOOGLE_CLIENT_ID: 'a' } }).errors).toEqual(['GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET phải đặt cùng nhau (hoặc bỏ trống cả hai)']);
    expect(checkConfig({ ...prod, rawOauth: { FACEBOOK_APP_ID: 'a', FACEBOOK_APP_SECRET: 'b', GOOGLE_CLIENT_ID: '' } }).errors).toEqual([]);
  });

  it('thiếu SMTP, ngân hàng: chỉ cảnh báo', () => {
    const r = checkConfig({ ...prod, platformSmtp: null, platformBank: null, rawMailLog: '1' });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(3);
  });

  it('local chỉ kiểm phần cơ bản, cho phép http://localhost', () => {
    const local = { ...prod, isProd: false, portalUrl: 'http://localhost:3200', publicBaseUrl: 'http://localhost:4100', corsOrigins: ['http://localhost:5173'], databaseUrl: prod.databaseAdminUrl };
    expect(checkConfig(local).errors).toEqual([]);
    expect(checkConfig({ ...local, secretKey: 'ngắn' }).errors).toEqual(['SECRET_KEY phải dài ít nhất 32 ký tự']);
  });

  it('SMTP nền tảng: địa chỉ gửi phải là email; Brevo bắt buộc PLATFORM_SMTP_FROM', () => {
    const brevo = { host: 'smtp-relay.brevo.com', user: '9abc01@smtp-brevo.com' };
    expect(checkConfig({ ...prod, platformSmtp: brevo }).errors.join()).toContain('PLATFORM_SMTP_FROM');
    expect(checkConfig({ ...prod, platformSmtp: { ...brevo, fromAddress: 'no-reply@example.com' } }).errors).toEqual([]);
    expect(checkConfig({ ...prod, platformSmtp: { host: 'smtp', user: 'apikey' } }).errors.join()).toContain('PLATFORM_SMTP_FROM');
  });

  it('ZaloPay, MoMo: production không đặt thì tắt; giá trị lạ là lỗi; sandbox ở production có cảnh báo', () => {
    expect([undefined, '', 'off', 'sandbox', 'production', 'live'].map((v) => parseGatewayEnv(v, true))).toEqual([null, null, null, 'sandbox', 'production', null]);
    expect(parseGatewayEnv(undefined, false)).toBe('sandbox');
    expect(checkConfig({ ...prod, rawMoMo: 'live' }).errors).toEqual(['MOMO_ENV phải là off, sandbox hoặc production']);
    expect(checkConfig({ ...prod, rawMoMo: 'sandbox' }).warnings).toHaveLength(1);
    expect(checkConfig({ ...prod, rawZaloPay: 'live' }).errors).toEqual(['ZALOPAY_ENV phải là off, sandbox hoặc production']);
    expect(checkConfig({ ...prod, rawZaloPay: 'production' })).toEqual({ errors: [], warnings: [] });
    expect(checkConfig({ ...prod, rawZaloPay: 'sandbox' }).warnings.join()).toContain('tiền thử');
  });

  it('Zalo Checkout: giá trị lạ là lỗi; sandbox, hoặc tắt tác vụ nền thì cảnh báo', () => {
    expect(checkConfig({ ...prod, rawZaloCheckout: 'on' }).errors).toEqual(['ZALO_CHECKOUT_ENV phải là off, sandbox hoặc production']);
    expect(checkConfig({ ...prod, rawZaloCheckout: 'production' })).toEqual({ errors: [], warnings: [] });
    expect(checkConfig({ ...prod, rawZaloCheckout: 'sandbox' }).warnings).toHaveLength(1);
    expect(checkConfig({ ...prod, rawZaloCheckout: 'production', paymentCheckIntervalMs: 0 }).warnings.join()).toContain('báo lại Zalo');
  });
});

it('ADMIN_URL tùy chọn, chỉ chấp nhận HTTPS ngoài máy local khi chạy production', () => {
  expect(checkConfig({ ...prod, adminUrl: 'https://admin.example.vn' }).errors).toEqual([]);
  for (const adminUrl of ['http://admin.example.vn', 'https://localhost:3400']) {
    expect(checkConfig({ ...prod, adminUrl }).errors.join()).toContain('ADMIN_URL');
  }
});

it('SERVER_PUBLIC_IP chỉ nhận từng địa chỉ IPv4 hoặc IPv6', () => {
  expect(checkConfig({ ...prod, serverIps: ['192.0.2.1', '2001:db8::1'] }).errors).toEqual([]);
  for (const ip of ['', 'example.com', '256.0.0.1', '::1/64', 'fe80::1%eth0'])
    expect(checkConfig({ ...prod, serverIps: ['192.0.2.1', ip] }).errors).toContain('SERVER_PUBLIC_IP không hợp lệ');
});
