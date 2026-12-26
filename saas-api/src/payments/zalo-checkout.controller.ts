import { Body, Controller, Headers, HttpCode, Ip, Param, Post, Query } from '@nestjs/common';
import { channelOf } from '../common/channel';
import { assertUuid } from '../common/errors';
import { ZaloCheckoutService } from './zalo-checkout.service';

@Controller('v1/public')
export class ZaloCheckoutController {
  constructor(private readonly checkout: ZaloCheckoutService) {}

  /** Thiết bị đã đặt xin tham số mở màn xác nhận của Zalo cho đơn của chính nó. */
  @Post('orders/:clientRef/zalo-checkout')
  @HttpCode(200)
  ticket(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string, @Headers('user-agent') agent?: string, @Headers('origin') origin?: string) {
    return this.checkout.ticket(assertUuid(merchantId, 'merchantId'), assertUuid(clientRef, 'clientRef'), channelOf(agent, origin));
  }

  @Post('orders/:clientRef/zalo-checkout/opened')
  @HttpCode(204)
  opened(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string, @Ip() ip: string, @Body() body: unknown) {
    return this.checkout.opened(assertUuid(merchantId, 'merchantId'), ip, assertUuid(clientRef, 'clientRef'), body);
  }

  // Zalo chỉ cho khai một địa chỉ cho cả app nên hai đường này không có merchantId.
  @Post('webhooks/zalo-checkout/notify')
  @HttpCode(200)
  notify(@Body() body: unknown) {
    return this.checkout.notify(body);
  }

  @Post('webhooks/zalo-checkout/callback')
  @HttpCode(200)
  callback(@Body() body: unknown) {
    return this.checkout.callback(body);
  }
}
