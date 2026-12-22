import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import type { ManageShipping } from '@saas/schema';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, BuilderWrite, MerchantRoles } from '../auth/auth.guard';
import { ShippingService } from './shipping.service';

/** Cách nhận hàng và phí giao. Mọi vai trò xem; OWNER/ADMIN sửa. */
@Controller('v1/manage/shipping')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get()
  get(@Auth() a: AuthContext): Promise<ManageShipping> {
    return this.shipping.get(a.merchantId!);
  }

  @Put()
  @MerchantRoles('OWNER', 'ADMIN')
  @BuilderWrite()
  put(@Auth() a: AuthContext, @Body() body: unknown): Promise<ManageShipping> {
    return this.shipping.put(a.merchantId!, body);
  }
}
