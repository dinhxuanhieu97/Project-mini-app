import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Auth, AuthGuard } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { PlatformAdminGuard, PlatformCan, PlatformContext } from './platform-admin.guard';
import { PlatformMiniappsService } from './miniapps.service';
import { PlatformDirectoryService } from './directory.service';
import { PlatformCustomersService } from './customers.service';

@Controller('v1/platform')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class PlatformCustomersController {
  constructor(
    private readonly customers: PlatformCustomersService,
    private readonly directory: PlatformDirectoryService,
    private readonly miniapps: PlatformMiniappsService,
  ) {}

  @PlatformCan('customers.read')
  @Get('miniapps')
  listMiniapps(@Auth() a: PlatformContext, @Query() query: unknown) {
    return this.miniapps.list(a, query);
  }

  @PlatformCan('customers.read')
  @Get('miniapps/:shopId')
  miniapp(@Auth() a: PlatformContext, @Param('shopId') id: string) {
    return this.miniapps.detail(a, assertUuid(id, 'shopId'));
  }

  @PlatformCan('customers.support')
  @Put('miniapps/:shopId/support')
  supportMiniapp(@Auth() a: PlatformContext, @Param('shopId') id: string, @Body() body: unknown) {
    return this.miniapps.support(a, assertUuid(id, 'shopId'), body);
  }

  @PlatformCan('plans.read')
  @Get('shops/:id/features')
  shopFeatures(@Auth() a: PlatformContext, @Param('id') id: string) {
    return this.customers.features(a, 'shop', assertUuid(id, 'id'));
  }

  @PlatformCan('plans.grant')
  @Put('shops/:id/features/:key')
  setShopFeature(@Auth() a: PlatformContext, @Param('id') id: string, @Param('key') key: string, @Body() body: unknown) {
    return this.customers.setFeature(a, 'shop', assertUuid(id, 'id'), key, body);
  }

  @PlatformCan('plans.read')
  @Get('users/:id/features')
  userFeatures(@Auth() a: PlatformContext, @Param('id') id: string) {
    return this.customers.features(a, 'user', assertUuid(id, 'id'));
  }

  @PlatformCan('plans.grant')
  @Put('users/:id/features/:key')
  setUserFeature(@Auth() a: PlatformContext, @Param('id') id: string, @Param('key') key: string, @Body() body: unknown) {
    return this.customers.setFeature(a, 'user', assertUuid(id, 'id'), key, body);
  }

  @PlatformCan('customers.lock')
  @Post('users/:id/lock')
  @HttpCode(200)
  lock(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.change(a, assertUuid(id, 'id'), 'lock', body);
  }

  @PlatformCan('customers.lock')
  @Post('users/:id/unlock')
  @HttpCode(200)
  unlock(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.change(a, assertUuid(id, 'id'), 'unlock', body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/resend-verification')
  @HttpCode(200)
  resend(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.mail(a, assertUuid(id, 'id'), 'verify_email', body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/send-password-reset')
  @HttpCode(200)
  sendReset(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.mail(a, assertUuid(id, 'id'), 'reset_password', body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/revoke-sessions')
  @HttpCode(200)
  revoke(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.revoke(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.delete')
  @Post('users/:id/delete')
  @HttpCode(200)
  deleteMember(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.deleteMember(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.reset_2fa')
  @Post('users/:id/reset-2fa')
  @HttpCode(200)
  reset(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.reset(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.read')
  @Get('users/:id/notes')
  notes(@Auth() a: PlatformContext, @Param('id') id: string, @Query() query: unknown) {
    return this.directory.notes(a, assertUuid(id, 'id'), query);
  }

  @PlatformCan('customers.read')
  @Get('users/:id/history')
  history(@Auth() a: PlatformContext, @Param('id') id: string, @Query() query: unknown) {
    return this.directory.history(a, assertUuid(id, 'id'), query);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/notes')
  @HttpCode(200)
  addNote(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.addNote(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/rename')
  @HttpCode(200)
  rename(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.rename(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/request-email')
  @HttpCode(200)
  requestEmail(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.requestEmail(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/resend-email')
  @HttpCode(200)
  resendEmail(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.resendEmail(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.support')
  @Post('users/:id/cancel-email')
  @HttpCode(200)
  cancelEmail(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.cancelEmail(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('customers.lock')
  @Post('shops/:id/suspend')
  @HttpCode(200)
  suspend(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.change(a, assertUuid(id, 'id'), 'suspend', body);
  }

  @PlatformCan('customers.lock')
  @Post('shops/:id/resume')
  @HttpCode(200)
  resume(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.customers.change(a, assertUuid(id, 'id'), 'resume', body);
  }

  @PlatformCan('overview.read')
  @Get('overview')
  overview(@Auth() a: PlatformContext) {
    return this.directory.overview(a);
  }

  @PlatformCan('customers.read')
  @Post('users/search')
  @HttpCode(200)
  users(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.directory.search(a, 'users', body);
  }

  @PlatformCan('customers.read')
  @Get('users/:id')
  user(@Auth() a: PlatformContext, @Param('id') id: string) {
    return this.directory.user(a, assertUuid(id, 'id'));
  }

  @PlatformCan('customers.read')
  @Post('shops/search')
  @HttpCode(200)
  shops(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.directory.search(a, 'shops', body);
  }

  @PlatformCan('customers.read')
  @Get('shops/:id')
  shop(@Auth() a: PlatformContext, @Param('id') id: string) {
    return this.directory.shop(a, assertUuid(id, 'id'));
  }
}
