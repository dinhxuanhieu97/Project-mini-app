import { Body, Controller, Req, Delete, Get, Headers, HttpCode, Inject, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { sepayAuth } from './sepay-hmac';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { channelOf } from '../common/channel';
import { assertUuid } from '../common/errors';
import { MediaOptions } from '../content/media.service';
import { MEDIA_OPTIONS } from '../tokens';
import { HandlingService } from './handling.service';
import { PaymentsService } from './payments.service';

/** Nơi nhận tiền: ai quản lý shop xem được, chỉ chủ shop đổi được (kèm mật khẩu). */
@Controller('v1/manage/payments')
@UseGuards(AuthGuard)
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly handling: HandlingService,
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

  @MerchantRoles('OWNER')
  @Put('account/sepay-api')
  putSepayApi(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.payments.sepayApi(a.merchantId!, a.userId, body, true);
  }

  @MerchantRoles('OWNER')
  @Delete('account/sepay-api')
  deleteSepayApi(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.payments.sepayApi(a.merchantId!, a.userId, body, false);
  }

  @Post('account/webhook-key')
  @HttpCode(200)
  @MerchantRoles('OWNER')
  rotate(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.payments.rotateKey(a.merchantId!, a.userId, body);
  }

  // Từ đây trở xuống là việc hằng ngày với đơn và tiền: mọi vai trò làm được, có lưu tên người làm.
  /** `view=check`: chỉ khoản cần kiểm tra. */
  @Get('transactions')
  @MerchantRoles(...ALL_ROLES)
  transactions(@Auth() a: AuthContext, @Query('view') view: unknown) {
    return this.handling.list(a.merchantId!, view === 'check');
  }

  /** Số khoản cần kiểm tra, cho menu của Portal. */
  @Get('summary')
  @MerchantRoles(...ALL_ROLES)
  summary(@Auth() a: AuthContext) {
    return this.handling.summary(a.merchantId!);
  }

  /** Đơn có thể nhận khoản này; `q` tìm theo mã đơn, tên hoặc số điện thoại khách. */
  @Get('transactions/:id/orders')
  @MerchantRoles(...ALL_ROLES)
  orders(@Auth() a: AuthContext, @Param('id') id: string, @Query('q') q: unknown) {
    return this.handling.orders(a.merchantId!, assertUuid(id, 'id'), typeof q === 'string' ? q : '');
  }

  @Post('transactions/:id/assign')
  @HttpCode(200)
  @MerchantRoles(...ALL_ROLES)
  assign(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.handling.assign(a.merchantId!, a.userId, assertUuid(id, 'id'), body);
  }

  @Post('transactions/:id/dismiss')
  @HttpCode(204)
  @MerchantRoles(...ALL_ROLES)
  dismiss(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.handling.dismiss(a.merchantId!, a.userId, assertUuid(id, 'id'));
  }

  /** "Đã nhận tiền": ghi nhận phần còn thiếu của đơn mà hệ thống không tự thấy được. */
  @Post('orders/:id/received')
  @HttpCode(200)
  @MerchantRoles(...ALL_ROLES)
  received(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.handling.received(a.merchantId!, a.userId, assertUuid(id, 'id'), body);
  }

  @Post('actions/:id/undo')
  @HttpCode(204)
  @MerchantRoles(...ALL_ROLES)
  undo(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.handling.undo(a.merchantId!, a.userId, assertUuid(id, 'id'));
  }
}

@Controller('v1/public')
export class PublicPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payment-options')
  options(@Query('merchantId') merchantId: unknown, @Headers('user-agent') agent?: string, @Headers('origin') origin?: string) {
    return this.payments.options(assertUuid(merchantId, 'merchantId'), channelOf(agent, origin));
  }

  /** Trả 200 khi xử lý xong, success chỉ đúng nếu khoản này giúp đơn đủ tiền. */
  @Post('webhooks/sepay')
  @HttpCode(200)
  async sepay(@Query('merchantId') merchantId: unknown, @Body() body: unknown, @Req() req: Request) {
    const success = await this.payments.ingest(assertUuid(merchantId, 'merchantId'), sepayAuth(req), body);
    return { success };
  }
}
