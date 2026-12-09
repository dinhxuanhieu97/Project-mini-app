import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { AddonsService } from './addons.service';

/** Kho tiện ích: mọi vai trò xem danh mục; chỉ OWNER/ADMIN nhận thêm. */
@Controller('v1/manage/addons')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class AddonsController {
  constructor(private readonly addons: AddonsService) {}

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
}
