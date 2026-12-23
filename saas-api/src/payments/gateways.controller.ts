import { Body, Controller, Delete, Get, Headers, HttpCode, Ip, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { GatewayProvider } from '@saas/schema';
import { Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { channelOf } from '../common/channel';
import { assertUuid, notFound } from '../common/errors';
import { GatewaysService } from './gateways.service';

function known(provider: string): GatewayProvider {
  const p = GatewayProvider.safeParse(provider);
  if (!p.success) throw notFound('Cổng thanh toán này chưa mở');
  return p.data;
}

/** Cổng thanh toán của shop: chỉ chủ shop nối, đổi, ngừng (kèm mật khẩu). Khóa không bao giờ được trả lại. */
@Controller('v1/manage/payments/gateways')
@UseGuards(AuthGuard)
export class GatewaysController {
  constructor(private readonly gateways: GatewaysService) {}

  @Get()
  @MerchantRoles('OWNER', 'ADMIN')
  list(@Auth() a: AuthContext) {
    return this.gateways.list(a.merchantId!);
  }

  @Put(':provider')
  @MerchantRoles('OWNER')
  connect(@Auth() a: AuthContext, @Param('provider') provider: string, @Body() body: unknown) {
    return this.gateways.connect(a.merchantId!, a.userId, known(provider), body);
  }

  @Delete(':provider')
  @MerchantRoles('OWNER')
  disconnect(@Auth() a: AuthContext, @Param('provider') provider: string, @Body() body: unknown) {
    return this.gateways.disconnect(a.merchantId!, a.userId, known(provider), body);
  }
}

@Controller('v1/public')
export class PublicGatewaysController {
  constructor(private readonly gateways: GatewaysService) {}

  /** Thiết bị đã đặt xin mã trả tiền cho đơn của chính nó. */
  @Post('orders/:clientRef/payments')
  @HttpCode(200)
  pay(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string, @Ip() ip: string, @Headers('user-agent') agent?: string) {
    return this.gateways.pay(assertUuid(merchantId, 'merchantId'), ip, assertUuid(clientRef, 'clientRef'), channelOf(agent));
  }

  @Post('webhooks/zalopay')
  @HttpCode(200)
  zalopay(@Query('merchantId') merchantId: unknown, @Body() body: unknown) {
    return this.gateways.zalopayCallback(assertUuid(merchantId, 'merchantId'), body);
  }
}
