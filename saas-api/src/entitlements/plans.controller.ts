import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { PlansService } from './plans.service';

/** Gói của cửa hàng: mọi vai trò xem; chỉ OWNER đưa về Miễn phí. Mua gói: `addons/:key/orders`. */
@Controller('v1/manage/plans')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  view(@Auth() a: AuthContext) {
    return this.plans.view(a.merchantId!);
  }

  @Post('free')
  @HttpCode(200)
  @MerchantRoles('OWNER')
  toFree(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.plans.toFree(a.merchantId!, a.userId, body);
  }
}
