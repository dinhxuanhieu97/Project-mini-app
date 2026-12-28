import { RequiresFeature } from '../auth/auth.guard';
import { Body, Controller, Delete, Get, Header, Headers, HttpCode, Ip, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { GatewayProvider } from '@saas/schema';
import { Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { channelOf } from '../common/channel';
import { assertUuid, notFound } from '../common/errors';
import { GatewaysService } from './gateways.service';

const RETURN_PAGE = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Quay lại Zalo</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:28rem;margin:20vh auto 0;padding:0 1.5rem;text-align:center"><h1 style="font-size:1.25rem">Bạn hãy quay lại Zalo</h1><p>Mở lại đơn hàng trong Mini App để xem tiền đã tới cửa hàng chưa.</p></body></html>`;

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
  @RequiresFeature('wallet_gateways')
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
  pay(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string, @Ip() ip: string, @Headers('user-agent') agent?: string, @Headers('origin') origin?: string) {
    return this.gateways.pay(assertUuid(merchantId, 'merchantId'), ip, assertUuid(clientRef, 'clientRef'), channelOf(agent, origin));
  }

  /** Nơi cổng đưa khách quay về. Không nói đã trả hay chưa: chỉ máy chủ biết, và khách xem ở đơn hàng. */
  @Get('payments/return')
  @Header('content-type', 'text/html; charset=utf-8')
  @Header('cache-control', 'no-store')
  back() {
    return RETURN_PAGE;
  }

  @Post('webhooks/momo')
  @HttpCode(204)
  momo(@Query('merchantId') merchantId: unknown, @Body() body: unknown) {
    return this.gateways.momoIpn(assertUuid(merchantId, 'merchantId'), body);
  }

  @Post('webhooks/zalopay')
  @HttpCode(200)
  zalopay(@Query('merchantId') merchantId: unknown, @Body() body: unknown) {
    return this.gateways.zalopayCallback(assertUuid(merchantId, 'merchantId'), body);
  }
}
