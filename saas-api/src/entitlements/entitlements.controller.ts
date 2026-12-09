import { Controller, Get, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { EntitlementsService } from './entitlements.service';

/** Hạn mức của cửa hàng: giới hạn hiện hành và mức đã dùng. Mọi vai trò xem được. */
@Controller('v1/manage/entitlements')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class EntitlementsController {
  constructor(private readonly entitlements: EntitlementsService) {}

  @Get('summary')
  summary(@Auth() a: AuthContext) {
    return this.entitlements.summary(a.merchantId!);
  }
}
