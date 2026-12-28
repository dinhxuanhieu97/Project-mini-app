import { RequiresFeature } from '../auth/auth.guard';
import { Body, Controller, Get, Header, Param, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { CustomersService } from './customers.service';

/**
 * Khách hàng của cửa hàng. Mọi vai trò xem, sửa ghi chú và nhãn; chỉ chủ và quản lý tải cả danh sách.
 * Không có API công khai nào trả dữ liệu khách theo số điện thoại (BR-080).
 */
@Controller('v1/manage/customers')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@Auth() a: AuthContext, @Query() query: unknown) {
    return this.customers.list(a.merchantId!, query);
  }

  @Get('export')
  @RequiresFeature('customers_export')
  @MerchantRoles('OWNER', 'ADMIN')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async export(@Auth() a: AuthContext, @Res() res: Response, @Query() query: unknown) {
    res.send(await this.customers.export(a.merchantId!, query));
  }

  @Get('overview')
  overview(@Auth() a: AuthContext) {
    return this.customers.overview(a.merchantId!);
  }

  @Get(':id')
  detail(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.customers.detail(a.merchantId!, assertUuid(id, 'id'));
  }

  @Put(':id')
  update(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.update(a.merchantId!, assertUuid(id, 'id'), body);
  }
}
