import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import type { ManageProfile } from '@saas/schema';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, BuilderWrite, MerchantRoles } from '../auth/auth.guard';
import { ProfileService } from './profile.service';

/** Thông tin cửa hàng. Mọi vai trò xem; OWNER/ADMIN sửa. Logic và truy vấn ở `ProfileService`. */
@Controller('v1/manage/profile')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  get(@Auth() a: AuthContext): Promise<ManageProfile> {
    return this.profile.get(a.merchantId!);
  }

  @Put()
  @MerchantRoles('OWNER', 'ADMIN')
  @BuilderWrite()
  put(@Auth() a: AuthContext, @Body() body: unknown): Promise<ManageProfile> {
    return this.profile.put(a.merchantId!, body);
  }
}
