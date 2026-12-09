import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Auth, AuthContext, AuthGuard } from '../auth/auth.guard';
import { assertUuid, badRequest } from '../common/errors';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PlatformService } from './platform.service';

/** Quản trị nền tảng: xử lý tiền nạp ví không tự khớp được (S83). */
@Controller('v1/platform')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('topups')
  topups(@Auth() a: AuthContext, @Query('status') status?: string) {
    if (status !== undefined && status !== 'open' && status !== 'done') throw badRequest('status là open hoặc done');
    return this.platform.topups(a.userId, status ?? 'open');
  }

  @Get('wallets/:code')
  wallet(@Auth() a: AuthContext, @Param('code') code: string) {
    return this.platform.wallet(a.userId, code);
  }

  @Post('topups/:id/assign')
  @HttpCode(200)
  assign(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.assign(a.userId, assertUuid(id, 'id'), body);
  }

  @Get('invoices')
  invoices(@Auth() a: AuthContext, @Query('status') status?: string) {
    if (status !== undefined && status !== 'pending' && status !== 'issued') throw badRequest('status là pending hoặc issued');
    return this.platform.invoices(a.userId, status ?? 'pending');
  }

  @Get('invoices/summary')
  invoiceSummary(@Auth() a: AuthContext) {
    return this.platform.invoiceSummary(a.userId);
  }

  @Post('invoices/:id/revise')
  @HttpCode(200)
  revise(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.revise(a.userId, assertUuid(id, 'id'), body);
  }

  @Post('invoices/:id/issue')
  @HttpCode(200)
  issue(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.issue(a.userId, assertUuid(id, 'id'), body);
  }

  @Post('topups/:id/close')
  @HttpCode(200)
  close(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.close(a.userId, assertUuid(id, 'id'), body);
  }
}
