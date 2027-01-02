import 'reflect-metadata';
import { captureSepayBody } from './payments/sepay-hmac';
import { NestFactory } from '@nestjs/core';
import { HttpStatus } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ApiError } from './common/errors';
import { localizeErrors } from './common/i18n';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { LogMailSender } from './alerts/mail-sender';
import { parseVatRate, platformAccount } from './wallet/wallet.service';
import { AppModule, DEFAULT_AUTH, DEFAULT_MEDIA_LIMITS } from './app.module';
import { config } from './config';
import { publicRateLimit, type RateLimits } from './common/rate-limits';
import { RATE_LIMITS } from './tokens';
import { DbService } from './db/db.service';

/** RLS chỉ có tác dụng khi role ứng dụng không phải superuser và không BYPASSRLS: sai thì không chạy. */
export async function assertAppRole(db: DbService) {
  const r = (await db.pool.query('SELECT current_user AS name, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user')).rows[0];
  if (!r || r.rolsuper || r.rolbypassrls) {
    throw new Error(`DATABASE_URL dùng role ${r?.name ?? '?'} có quyền vượt RLS (superuser/BYPASSRLS). Dùng role ứng dụng, xem saas-infra/deploy/postgres.`);
  }
}

export function configureApp(app: NestExpressApplication, opts: { corsOrigins?: string[]; trustProxy?: boolean | number | string } = {}) {
  // IP khách lấy từ X-Forwarded-For do proxy tin cậy ghi (reverse proxy, máy chủ Portal). Xem parseTrustProxy.
  app.set('trust proxy', opts.trustProxy ?? 'loopback, uniquelocal');
  // Đứng trước mọi thứ có thể báo lỗi.
  app.use(localizeErrors);
  // Giới hạn theo IP cho mọi đường công khai; chạy trước router.
  app.use(publicRateLimit(app.get<RateLimits>(RATE_LIMITS)));
  // Chỉ origin trong danh sách được gọi API từ trình duyệt (runtime Mini App, Portal).
  // Không dùng cookie nên không bật credentials.
  app.enableCors({ origin: opts.corsOrigins ?? [], methods: ['GET', 'POST', 'PUT', 'DELETE'], maxAge: 600 });
  // App Config có thể lớn hơn mặc định 100kb.
  app.useBodyParser('json', { limit: '512kb', verify: captureSepayBody });
  // Tải ảnh: thân request là nội dung file.
  app.useBodyParser('raw', { type: ['image/jpeg', 'image/png', 'image/webp'], limit: DEFAULT_MEDIA_LIMITS.maxBytes });
  app.use((error: { type?: string }, req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST' || !/^\/v1\/public\/feedback\/images\/?$/i.test(req.path) || error.type !== 'entity.too.large') return next(error);
    const tooLarge = new ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', 'Ảnh quá 3 MB. Chọn ảnh nhỏ hơn hoặc gửi phản ánh không kèm ảnh.');
    res.status(tooLarge.getStatus()).json(tooLarge.getResponse());
  });
  app.enableShutdownHooks();
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot({
      databaseUrl: config.databaseUrl,
      runtimeVersion: config.runtimeVersion,
      auth: { ...DEFAULT_AUTH, jwtSecret: config.jwtSecret },
      oauth: { providers: config.oauthProviders },
      media: { ...DEFAULT_MEDIA_LIMITS, dir: config.mediaDir, publicBaseUrl: config.publicBaseUrl },
      wallet: { account: config.platformBank ? platformAccount(config.platformBank) : null, vatRate: parseVatRate(process.env.PLATFORM_VAT_RATE) },
      plansOnSale: config.plansOnSale,
      gateways: { zalopay: config.zalopayEnv, momo: config.momoEnv, zaloCheckout: config.zaloCheckoutEnv, intervalMs: config.paymentCheckIntervalMs, sepayIntervalMs: config.sepayIntervalMs, serverIps: config.serverIps },
      alerts: {
        secretKey: config.secretKey,
        intervalMs: config.alertIntervalMs,
        portalUrl: config.portalUrl,
        adminUrl: config.adminUrl,
        platformSmtp: config.platformSmtp,
        ...(config.mailLog ? { mailer: new LogMailSender() } : {}),
      },
    }),
  );
  await assertAppRole(app.get(DbService));
  configureApp(app, { corsOrigins: config.corsOrigins, trustProxy: config.trustProxy });
  await app.listen(config.port);
  console.log(`API chạy tại http://localhost:${config.port}`);
}

if (require.main === module) void bootstrap();
