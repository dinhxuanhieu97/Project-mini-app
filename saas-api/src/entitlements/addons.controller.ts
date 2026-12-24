import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { AddonOrdersService } from './addon-orders.service';
import { AddonsService } from './addons.service';

/** Kho tiện ích: mọi vai trò xem danh mục; chỉ OWNER/ADMIN mua và xem đơn mua. */
@Controller('v1/manage/addons')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class AddonsController {
  constructor(
    private readonly addons: AddonsService,
    private readonly orders: AddonOrdersService,
  ) {}

  @Get()
  list(@Auth() a: AuthContext) {
    return this.addons.list(a.merchantId!);
  }

  @Post(':key/claim')
  @HttpCode(201)
  @MerchantRoles('OWNER', 'ADMIN')
  claim(@Auth() a: AuthContext, @Param('key') key: string) {
    return this.addons.claim(a.merchantId!, key);
  }

  /** Bấm Mua: đủ Credit thì mua luôn, thiếu thì mở đơn chờ chuyển khoản. */
  @Post(':key/orders')
  @HttpCode(201)
  @MerchantRoles('OWNER', 'ADMIN')
  open(@Auth() a: AuthContext, @Param('key') key: string, @Body() body: unknown) {
    return this.orders.open(a.merchantId!, a.userId, key, body);
  }

  @Get('order')
  @MerchantRoles('OWNER', 'ADMIN')
  order(@Auth() a: AuthContext) {
    return this.orders.current(a.merchantId!, a.userId);
  }

  @Delete('order')
  @MerchantRoles('OWNER', 'ADMIN')
  cancel(@Auth() a: AuthContext, @Query('id') id: unknown) {
    return this.orders.cancel(a.merchantId!, a.userId, assertUuid(id, 'id'));
  }
}
