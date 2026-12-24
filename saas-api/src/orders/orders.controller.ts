import { Body, Controller, Get, Headers, HttpCode, Ip, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { channelOf } from '../common/channel';
import { assertUuid } from '../common/errors';
import { OrdersService } from './orders.service';

const optional = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Đơn hàng của shop. Mọi vai trò (kể cả STAFF) được xem và xử lý đơn. */
@Controller('v1/manage/orders')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Auth() a: AuthContext, @Query() query: Record<string, unknown>) {
    return this.orders.list(a.merchantId!, optional(query.status), query);
  }

  @Get('summary')
  summary(@Auth() a: AuthContext) {
    return this.orders.summary(a.merchantId!);
  }

  @Put(':id/status')
  setStatus(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.orders.setStatus(a.merchantId!, assertUuid(id, 'id'), body);
  }
}

@Controller('v1/public/orders')
export class PublicOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @HttpCode(201)
  place(@Query('merchantId') merchantId: unknown, @Ip() ip: string, @Body() body: unknown, @Headers('user-agent') agent?: string, @Headers('origin') origin?: string) {
    return this.orders.place(assertUuid(merchantId, 'merchantId'), ip, body, channelOf(agent, origin));
  }

  /** Xem trước tiền, không ghi gì. Chỉ tính vào giới hạn chung của `v1/public/*`, không tính vào lượt đặt đơn. */
  @Post('quote')
  @HttpCode(200)
  quote(@Query('merchantId') merchantId: unknown, @Ip() ip: string, @Body() body: unknown) {
    return this.orders.quote(assertUuid(merchantId, 'merchantId'), ip, body);
  }

  @Get(':clientRef')
  receipt(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string, @Headers('user-agent') agent?: string, @Headers('origin') origin?: string) {
    return this.orders.receiptByRef(assertUuid(merchantId, 'merchantId'), assertUuid(clientRef, 'clientRef'), channelOf(agent, origin));
  }
}
