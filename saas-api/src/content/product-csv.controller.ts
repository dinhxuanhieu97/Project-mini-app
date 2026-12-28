import { RequiresFeature } from '../auth/auth.guard';
import { Body, Controller, Get, Header, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles, BuilderWrite } from '../auth/auth.guard';
import { ProductCsvService } from './product-csv.service';

/** Nhập/xuất sản phẩm bằng CSV. Mọi vai trò xuất được (đã xem được danh sách); chỉ OWNER/ADMIN nhập. */
@Controller('v1/manage/products')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class ProductCsvController {
  constructor(private readonly csv: ProductCsvService) {}

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async export(@Auth() a: AuthContext, @Res() res: Response) {
    const { csv } = await this.csv.export(a.merchantId!);
    res.send(csv);
  }

  @Post('import')
  @RequiresFeature('product_csv')
  @HttpCode(200)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  import(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.csv.import(a.merchantId!, body);
  }
}
