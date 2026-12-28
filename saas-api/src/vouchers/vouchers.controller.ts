import { RequiresFeature } from '../auth/auth.guard';
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { ManageVoucher } from '@saas/schema';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, BuilderWrite, MerchantRoles } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { VouchersService } from './vouchers.service';

/** Mã giảm giá. Mọi vai trò xem; OWNER/ADMIN tạo, sửa, dừng. */
@Controller('v1/manage/vouchers')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class VouchersController {
  constructor(private readonly vouchers: VouchersService) {}

  @Get()
  list(@Auth() a: AuthContext, @Query() query: unknown) {
    return this.vouchers.list(a.merchantId!, query);
  }

  @Post()
  @RequiresFeature('vouchers')
  @MerchantRoles('OWNER', 'ADMIN')
  @BuilderWrite()
  create(@Auth() a: AuthContext, @Body() body: unknown): Promise<ManageVoucher> {
    return this.vouchers.create(a.merchantId!, body);
  }

  @Put(':id')
  @RequiresFeature('vouchers')
  @MerchantRoles('OWNER', 'ADMIN')
  @BuilderWrite()
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown): Promise<ManageVoucher> {
    return this.vouchers.update(a.merchantId!, assertUuid(id, 'id'), body);
  }

  @Post(':id/stop')
  @HttpCode(200)
  @MerchantRoles('OWNER', 'ADMIN')
  stop(@Auth() a: AuthContext, @Param('id') id: string): Promise<ManageVoucher> {
    return this.vouchers.stop(a.merchantId!, assertUuid(id, 'id'));
  }
}
