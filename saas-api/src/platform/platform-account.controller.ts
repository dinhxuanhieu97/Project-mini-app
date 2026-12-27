import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Auth, AuthGuard } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { PlatformAccountService } from './platform-account.service';
import { PlatformAdminGuard, PlatformCan, PlatformContext } from './platform-admin.guard';

/** Tài khoản của chính người đang đăng nhập trang quản trị (S538). */
@Controller('v1/platform/account')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class PlatformAccountController {
  constructor(private readonly account: PlatformAccountService) {}

  @PlatformCan('session')
  @Put()
  rename(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.account.rename(a, body);
  }

  @PlatformCan('session')
  @Post('password')
  @HttpCode(200)
  password(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.account.changePassword(a, body);
  }

  @PlatformCan('session')
  @Get('sessions')
  sessions(@Auth() a: PlatformContext) {
    return this.account.sessions(a);
  }

  @PlatformCan('session')
  @Post('sessions/revoke-others')
  @HttpCode(200)
  revokeOthers(@Auth() a: PlatformContext) {
    return this.account.revokeOthers(a);
  }

  @PlatformCan('session')
  @Post('sessions/:id/revoke')
  @HttpCode(200)
  revoke(@Auth() a: PlatformContext, @Param('id') id: string) {
    return this.account.revoke(a, assertUuid(id, 'id'));
  }

  @PlatformCan('session')
  @Post('2fa/setup')
  @HttpCode(200)
  setup(@Auth() a: PlatformContext) {
    return this.account.setup(a);
  }

  @PlatformCan('session')
  @Post('2fa/enable')
  @HttpCode(200)
  enable(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.account.enable(a, body);
  }

  @PlatformCan('session')
  @Post('2fa/disable')
  @HttpCode(200)
  disable(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.account.disable(a, body);
  }

  @PlatformCan('session')
  @Post('2fa/recovery-codes')
  @HttpCode(200)
  recoveryCodes(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.account.recoveryCodes(a, body);
  }
}
