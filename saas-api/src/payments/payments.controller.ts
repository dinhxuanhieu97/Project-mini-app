import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { channelOf } from '../common/channel';
import { assertUuid } from '../common/errors';
import { MediaOptions } from '../content/media.service';
import { MEDIA_OPTIONS } from '../tokens';
import { PaymentsService } from './payments.service';

/** Nơi nhận tiền: ai quản lý shop xem được, chỉ chủ shop đổi được (kèm mật khẩu). */
@Controller('v1/manage/payments')
@UseGuards(AuthGuard)
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    @Inject(MEDIA_OPTIONS) private readonly urls: MediaOptions,
  ) {}

  /** Địa chỉ shop dán vào SePay. */
  private webhookUrl(merchantId: string) {
    return `${this.urls.publicBaseUrl.replace(/\/$/, '')}/v1/public/webhooks/sepay?merchantId=${merchantId}`;
  }

  @Get('account')
  @MerchantRoles('OWNER', 'ADMIN')
  async account(@Auth() a: AuthContext) {
    return { ...(await this.payments.account(a.merchantId!)), webhookUrl: this.webhookUrl(a.merchantId!) };
  }

  @Put('account')
  @MerchantRoles('OWNER')
  async save(@Auth() a: AuthContext, @Body() body: unknown) {
    return { ...(await this.payments.saveAccount(a.merchantId!, a.userId, body)), webhookUrl: this.webhookUrl(a.merchantId!) };
  }

  @Post('account/webhook-key')
  @HttpCode(200)
  @MerchantRoles('OWNER')
  rotate(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.payments.rotateKey(a.merchantId!, a.userId, body);
  }

  @Get('transactions')
  @MerchantRoles(...ALL_ROLES)
  transactions(@Auth() a: AuthContext) {
    return this.payments.transactions(a.merchantId!);
  }
}

@Controller('v1/public')
export class PublicPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payment-options')
  options(@Query('merchantId') merchantId: unknown, @Headers('user-agent') agent?: string) {
    return this.payments.options(assertUuid(merchantId, 'merchantId'), channelOf(agent));
  }

  /** SePay chỉ coi là thành công khi nhận HTTP 200 với đúng thân `{"success": true}`. */
  @Post('webhooks/sepay')
  @HttpCode(200)
  async sepay(@Query('merchantId') merchantId: unknown, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    await this.payments.ingest(assertUuid(merchantId, 'merchantId'), authorization, body);
    return { success: true };
  }
}
