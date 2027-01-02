import { PreviewAccessService } from './apps/preview-access.service';
import './common/zod-vi';
import { Controller, DynamicModule, Get, Module } from '@nestjs/common';
import { AlertDispatcher } from './alerts/alert-dispatcher';
import { AlertsController } from './alerts/alerts.controller';
import { AlertOptions, AlertsService } from './alerts/alerts.service';
import { SmtpMailSender } from './alerts/mail-sender';
import { PlatformMiniappsService } from './platform/miniapps.service';
import { MiniappRemindersService } from './alerts/miniapp-reminders.service';
import { PlanRemindersService } from './alerts/plan-reminders.service';
import { InvoiceRemindersService } from './alerts/invoice-reminders.service';
import { AppsController } from './apps/apps.controller';
import { EntitlementsController } from './entitlements/entitlements.controller';
import { EntitlementsService } from './entitlements/entitlements.service';
import { AddonsController } from './entitlements/addons.controller';
import { AddonsService } from './entitlements/addons.service';
import { PlansController } from './entitlements/plans.controller';
import { PlansService } from './entitlements/plans.service';
import { AddonOrdersService } from './entitlements/addon-orders.service';
import { AppsService } from './apps/apps.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AccountService } from './auth/account.service';
import { TwoFactorService } from './auth/two-factor.service';
import { OAuthController } from './auth/oauth.controller';
import { OAuthService } from './auth/oauth.service';
import type { OAuthOptions } from './auth/oauth-providers';
import { MembersController } from './members/members.controller';
import { MembersService } from './members/members.service';
import { AuthOptions, AuthService } from './auth/auth.service';
import { BookingsController, PublicBookingsController } from './bookings/bookings.controller';
import { BookingLimits, BookingsService } from './bookings/bookings.service';
import { ContentController, PublicContentController } from './content/content.controller';
import { ProductCsvController } from './content/product-csv.controller';
import { ProductCsvService } from './content/product-csv.service';
import { ContentService } from './content/content.service';
import { MediaOptions, MediaService } from './content/media.service';
import { DbService } from './db/db.service';
import { FeedbackController, PublicFeedbackController } from './feedback/feedback.controller';
import { FeedbackService, type FeedbackOptions } from './feedback/feedback.service';
import { DossiersController, PublicDossiersController } from './dossiers/dossiers.controller';
import { DossiersService, type DossierOptions } from './dossiers/dossiers.service';
import { CustomersController } from './customers/customers.controller';
import { CustomersService } from './customers/customers.service';
import { OrdersController, PublicOrdersController } from './orders/orders.controller';
import { OrderOptions, OrdersService } from './orders/orders.service';
import { PaymentsController, PublicPaymentsController } from './payments/payments.controller';
import { HandlingService } from './payments/handling.service';
import { PaymentsService } from './payments/payments.service';
import { GatewaysController, PublicGatewaysController } from './payments/gateways.controller';
import { GatewaysService, type GatewayOptions } from './payments/gateways.service';
import { ZaloCheckoutController } from './payments/zalo-checkout.controller';
import { ZaloCheckoutService } from './payments/zalo-checkout.service';
import { SepayAccess } from './payments/sepay-access';
import { SepayChecker } from './payments/sepay-checker';
import { PaymentChecker } from './payments/payment-checker';
import { PublicController } from './public/public.controller';
import { ShippingController } from './shipping/shipping.controller';
import { ShippingService } from './shipping/shipping.service';
import { VouchersController } from './vouchers/vouchers.controller';
import { VouchersService } from './vouchers/vouchers.service';
import { ProfileController } from './profile/profile.controller';
import { SetupController } from './setup/setup.controller';
import { LaunchService } from './public/launch.service';
import { ShareCardService } from './public/share-card.service';
import { ProfileService } from './profile/profile.service';
import { SetupService } from './setup/setup.service';
import { SampleImagesService } from './templates/sample-images.service';
import { PublicTemplatesController, SampleImagesController, ShopsController } from './templates/templates.controller';
import { ShopsService } from './templates/shops.service';
import { ShopRemovalService } from './templates/shop-removal.service';
import { ShopPurgeService } from './templates/shop-purge.service';
import { TemplatesService } from './templates/templates.service';
import { DraftTemplateController } from './templates/draft-template.controller';
import { DraftTemplateService } from './templates/draft-template.service';
import { PlatformDirectoryService } from './platform/directory.service';
import { PlatformCustomersController } from './platform/customers.controller';
import { PlatformCustomersService } from './platform/customers.service';
import { PlatformAccountController } from './platform/platform-account.controller';
import { PlatformAccountService } from './platform/platform-account.service';
import { SalesSettingsService } from './platform/sales-settings.service';
import { PlatformCreditService } from './platform/credit.service';
import { BankAccountsService } from './platform/bank-accounts.service';
import { PlatformAccessService } from './platform/platform-access.service';
import { PlatformController, PlatformLoginController } from './platform/platform.controller';
import { PlatformAdminGuard } from './platform/platform-admin.guard';
import { PlatformService } from './platform/platform.service';
import { BillingController, WalletController, PublicWalletController } from './wallet/wallet.controller';
import { BillingService } from './wallet/billing.service';
import { WalletOptions, WalletService } from './wallet/wallet.service';
import { DEFAULT_RATE_LIMITS, type RateLimits } from './common/rate-limits';
import { PLANS_ON_SALE, OAUTH_OPTIONS, RATE_LIMITS, ALERT_OPTIONS, GATEWAY_OPTIONS, WALLET_OPTIONS, AUTH_OPTIONS, BOOKING_LIMITS, MEDIA_OPTIONS, ORDER_OPTIONS, FEEDBACK_OPTIONS, DOSSIER_OPTIONS, RUNTIME_VERSION } from './tokens';

@Controller('health')
class HealthController {
  constructor(private readonly db: DbService) {}

  @Get('live')
  live() {
    return { ok: true };
  }

  @Get('ready')
  async ready() {
    await this.db.pool.query('SELECT 1');
    return { ok: true };
  }
}

export interface AppOptions {
  databaseUrl: string;
  runtimeVersion: number;
  auth: AuthOptions;
  media: MediaOptions;
  orders?: Partial<OrderOptions>;
  feedback?: Partial<FeedbackOptions>;
  dossiers?: Partial<DossierOptions>;
  bookings?: Partial<BookingLimits>;
  /** `secretKey` mã hóa mật khẩu SMTP trước khi lưu. Tác vụ gửi thư tắt nếu không đặt `intervalMs`. */
  alerts: Partial<AlertOptions> & { secretKey: string };
  /** Cổng thanh toán của shop (ADR-007); không đặt `zalopay`, `momo` = chưa mở. */
  gateways?: Partial<GatewayOptions>;
  /** Đăng nhập Google, Facebook; nhà cung cấp không có khóa thì tắt. Redirect URI dựng từ `alerts.portalUrl`. */
  oauth?: Omit<OAuthOptions, 'portalUrl'>;
  /** Tài khoản nền tảng nhận nạp ví; không đặt = tắt nạp. */
  wallet?: Partial<WalletOptions>;
  /** Công tắc bán gói trả phí (S512); không đặt = tắt. */
  plansOnSale?: boolean;
  /** Giới hạn theo IP (T1); thiếu trường nào lấy mặc định. */
  limits?: Partial<RateLimits>;
}

export const DEFAULT_AUTH: Omit<AuthOptions, 'jwtSecret'> = {
  accessTtlSeconds: 15 * 60,
  refreshTtlSeconds: 7 * 24 * 3600,
  shortSessionTtlSeconds: 12 * 3600,
  // Khóa cả tài khoản chỉ là chốt chặn cuối khi bị dò từ nhiều IP; sai nhiều ở một IP đã bị chặn theo IP + email (S11).
  maxFailedLogins: 20,
  lockMinutes: 15,
};

// S88: Nâng perIp lên 100/120 (từ 30/20) để CGNAT nhiều người dùng chung một IP không bị chặn nhầm.
export const DEFAULT_ORDER_LIMITS: OrderOptions = { perIp: 100, ipWindowSeconds: 600, perPhonePerHour: 5, wrongCodesPerIp: 20 };

export const DEFAULT_FEEDBACK_LIMITS: FeedbackOptions = { perIp: 100, uploadsPerIp: 30, ipWindowSeconds: 600, perPhonePerDay: 5 };

// S345: 30 lần tra/10 phút/IP; sai 4 số cuối 5 lần thì khóa mã đó 1 giờ (10.000 tổ hợp → tối đa khoảng 120 lần thử/ngày/mã).
export const DEFAULT_DOSSIER_LIMITS: DossierOptions = { perIp: 30, ipWindowSeconds: 600, failuresPerCode: 5, lockSeconds: 3600 };

export const DEFAULT_BOOKING_LIMITS: BookingLimits = { perIp: 60, ipWindowSeconds: 600, upcomingPerPhone: 3 };

export const DEFAULT_MEDIA_LIMITS = { maxBytes: 3 * 1024 * 1024 };

@Module({})
export class AppModule {
  static forRoot(opts: AppOptions): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, OAuthController, AppsController, DraftTemplateController, PublicController, ContentController, PublicContentController, OrdersController, PublicOrdersController, FeedbackController, PublicFeedbackController, DossiersController, PublicDossiersController, CustomersController, PaymentsController, PublicPaymentsController, GatewaysController, PublicGatewaysController, ZaloCheckoutController, AlertsController, BookingsController, PublicBookingsController, PublicTemplatesController, ShopsController, SetupController, ProfileController, ShippingController, VouchersController, SampleImagesController, ProductCsvController, EntitlementsController, AddonsController, PlansController, WalletController, BillingController, PublicWalletController, PlatformController, PlatformLoginController, PlatformAccountController, PlatformCustomersController, MembersController],
      providers: [
        { provide: DbService, useFactory: () => new DbService(opts.databaseUrl) },
        { provide: RUNTIME_VERSION, useValue: opts.runtimeVersion },
        { provide: AUTH_OPTIONS, useValue: opts.auth },
        { provide: OAUTH_OPTIONS, useValue: { providers: {}, ...opts.oauth, portalUrl: opts.alerts.portalUrl ?? '' } satisfies OAuthOptions },
        { provide: RATE_LIMITS, useValue: { ...DEFAULT_RATE_LIMITS, ...opts.limits } satisfies RateLimits },
        { provide: MEDIA_OPTIONS, useValue: opts.media },
        { provide: ORDER_OPTIONS, useValue: { ...DEFAULT_ORDER_LIMITS, ...opts.orders } },
        OrdersService,
        { provide: FEEDBACK_OPTIONS, useValue: { ...DEFAULT_FEEDBACK_LIMITS, ...opts.feedback } },
        FeedbackService,
        { provide: DOSSIER_OPTIONS, useValue: { ...DEFAULT_DOSSIER_LIMITS, ...opts.dossiers } },
        DossiersService,
        CustomersService,
        { provide: BOOKING_LIMITS, useValue: { ...DEFAULT_BOOKING_LIMITS, ...opts.bookings } },
        BookingsService,
        { provide: GATEWAY_OPTIONS, useValue: { zalopay: null, momo: null, zaloCheckout: null, intervalMs: 0, perIp: 100, ...opts.gateways } satisfies GatewayOptions },
        GatewaysService,
        ZaloCheckoutService,
        PaymentChecker,
        SepayAccess,
        SepayChecker,
        HandlingService,
        PaymentsService,
        { provide: ALERT_OPTIONS, useFactory: () => ({ intervalMs: 0, portalUrl: null, mailer: new SmtpMailSender(), ...opts.alerts }) },
        AlertsService,
        AlertDispatcher,
        PlanRemindersService,
        MiniappRemindersService,
        PlatformMiniappsService,
        InvoiceRemindersService,
        WalletService,
        BillingService,
        PlatformCustomersService, PlatformDirectoryService,
        PlatformService,
        PlatformAccessService,
        BankAccountsService,
        PlatformCreditService,
        SalesSettingsService,
        PlatformAccountService,
        PlatformAdminGuard,
        { provide: PLANS_ON_SALE, useValue: opts.plansOnSale ?? false },
        { provide: WALLET_OPTIONS, useValue: { account: opts.wallet?.account ?? null, vatRate: opts.wallet?.vatRate === undefined ? 10 : opts.wallet.vatRate } satisfies WalletOptions },
        EntitlementsService,
        AddonsService,
        AddonOrdersService,
        PlansService,
        ContentService,
        MediaService,
        AppsService,
        LaunchService,
        ShareCardService,
        PreviewAccessService,
        ProfileService,
        ShippingService,
        VouchersService,
        SetupService,
        TemplatesService,
        ShopsService,
        DraftTemplateService,
        ShopRemovalService,
        ShopPurgeService,
        SampleImagesService,
        ProductCsvService,
        AuthService,
        AccountService,
        TwoFactorService,
        OAuthService,
        MembersService,
        AuthGuard,
      ],
    };
  }
}
