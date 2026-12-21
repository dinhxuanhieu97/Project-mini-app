import { ArgumentsHost, Body, Catch, Controller, Delete, Get, Header, HttpCode, Ip, Param, Post, Put, Query, UseFilters, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { DossierLookupLimit, DossiersService } from './dossiers.service';

@Catch(DossierLookupLimit)
class DossierLookupLimitFilter {
  catch(error: DossierLookupLimit, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>()
      .status(error.getStatus()).set('Retry-After', String(error.retryAfter)).json(error.getResponse());
  }
}

/** Hồ sơ của cơ quan. Mọi vai trò xem; chủ và quản trị thêm, sửa, xóa, nhập file (như phản ánh và nhập sản phẩm). */
@Controller('v1/manage/dossiers')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class DossiersController {
  constructor(private readonly dossiers: DossiersService) {}

  @Get()
  list(@Auth() auth: AuthContext, @Query('status') status?: unknown, @Query('q') q?: unknown, @Query('before') before?: unknown) {
    return this.dossiers.list(auth.merchantId!, { status, q }, before === undefined ? undefined : assertUuid(before, 'before'));
  }

  @Post()
  @MerchantRoles('OWNER', 'ADMIN')
  create(@Auth() auth: AuthContext, @Body() body: unknown) {
    return this.dossiers.create(auth.merchantId!, auth.userId, body);
  }

  @Post('import')
  @HttpCode(200)
  @MerchantRoles('OWNER', 'ADMIN')
  import(@Auth() auth: AuthContext, @Body() body: unknown) {
    return this.dossiers.import(auth.merchantId!, auth.userId, body);
  }

  @Put(':id')
  @MerchantRoles('OWNER', 'ADMIN')
  update(@Auth() auth: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.dossiers.update(auth.merchantId!, auth.userId, assertUuid(id, 'id'), body);
  }

  @Delete(':id')
  @HttpCode(204)
  @MerchantRoles('OWNER', 'ADMIN')
  async remove(@Auth() auth: AuthContext, @Param('id') id: string) {
    await this.dossiers.remove(auth.merchantId!, assertUuid(id, 'id'));
  }
}

/** Người dân tra hồ sơ. POST để mã và số không nằm trong URL hay nhật ký máy chủ. */
@Controller('v1/public/dossiers')
@UseFilters(DossierLookupLimitFilter)
export class PublicDossiersController {
  constructor(private readonly dossiers: DossiersService) {}

  @Post('lookup')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  lookup(@Query('merchantId') merchantId: unknown, @Ip() ip: string, @Body() body: unknown) {
    return this.dossiers.lookup(assertUuid(merchantId, 'merchantId'), ip, body);
  }
}
