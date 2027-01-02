import { Body, Controller, Delete, Get, Headers, HttpCode, Ip, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Auth, AuthGuard } from '../auth/auth.guard';
import { assertUuid, badRequest } from '../common/errors';
import { PlatformAdminGuard, PlatformCan, PlatformContext } from './platform-admin.guard';
import { PlatformService } from './platform.service';
import { SalesSettingsService } from './sales-settings.service';
import { PlatformCreditService } from './credit.service';
import { BankAccountsService } from './bank-accounts.service';
import { PlatformAccessService } from './platform-access.service';

@Controller('v1/platform/auth')
export class PlatformLoginController {
  constructor(private readonly access: PlatformAccessService) {}

  @PlatformCan('public')
  @Post('login')
  @HttpCode(200)
  login(@Body() body: unknown, @Ip() ip: string, @Headers('user-agent') ua?: string) {
    return this.access.login(body, ip, ua);
  }
}

@Controller('v1/platform')
@UseGuards(AuthGuard, PlatformAdminGuard)
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly access: PlatformAccessService,
    private readonly banks: BankAccountsService,
    private readonly credit: PlatformCreditService,
    private readonly sales: SalesSettingsService,
  ) {}

  @PlatformCan('settings.manage')
  @Get('sales-settings')
  salesSettings(@Auth() a: PlatformContext) {
    return this.sales.read(a);
  }

  @PlatformCan('settings.manage')
  @Put('sales-settings/support')
  setSalesSupport(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.sales.save(a, 'support', body);
  }

  @PlatformCan('settings.manage')
  @Put('sales-settings/features')
  setSalesFeatures(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.sales.save(a, 'features', body);
  }

  @PlatformCan('settings.manage')
  @Put('sales-settings/addons')
  setSalesAddons(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.sales.save(a, 'addons', body);
  }

  @PlatformCan('settings.manage')
  @Put('sales-settings/free-plan')
  setSalesFreePlan(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.sales.save(a, 'free-plan', body);
  }

  @PlatformCan('money.read')
  @Get('credit-limits')
  creditLimits(@Auth() a: PlatformContext) {
    return this.credit.limits(a);
  }

  @PlatformCan('money.limits')
  @Put('credit-limits')
  setCreditLimits(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.credit.setLimits(a, body);
  }

  @PlatformCan('money.adjust')
  @Post('shops/:id/credit-adjustments')
  @HttpCode(200)
  adjustCredit(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.credit.adjust(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('money.read')
  @Get('shops/:id/ledger')
  ledger(@Auth() a: PlatformContext, @Param('id') id: string, @Query() query: unknown) {
    return this.credit.ledger(a, assertUuid(id, 'id'), query);
  }

  @PlatformCan('bank.manage')
  @Get('bank-accounts')
  bankAccounts(@Auth() a: PlatformContext) {
    return this.banks.list(a);
  }

  @PlatformCan('bank.manage')
  @Post('bank-accounts')
  addBank(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.banks.change(a, 'add', null, body);
  }

  @PlatformCan('bank.manage')
  @Put('bank-accounts/sepay-api')
  putSepayApi(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.banks.sepayApi(a, body, true);
  }

  @PlatformCan('bank.manage')
  @Delete('bank-accounts/sepay-api')
  deleteSepayApi(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.banks.sepayApi(a, body, false);
  }

  @PlatformCan('bank.manage')
  @Put('bank-accounts/:id')
  editBank(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.banks.change(a, 'edit', id === 'env' ? id : assertUuid(id, 'id'), body);
  }

  @PlatformCan('bank.manage')
  @Post('bank-accounts/:id/disable')
  @HttpCode(200)
  disableBank(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.banks.change(a, 'disable', id === 'env' ? id : assertUuid(id, 'id'), body);
  }

  @PlatformCan('session')
  @Post('auth/logout')
  @HttpCode(204)
  logout(@Auth() a: PlatformContext) {
    return this.access.logout(a);
  }

  @PlatformCan('session')
  @Get('me')
  me(@Auth() a: PlatformContext) {
    return this.access.me(a);
  }

  @PlatformCan('staff.manage')
  @Get('staff')
  staff(@Auth() a: PlatformContext, @Query() query: unknown) {
    return this.access.staff(a, query);
  }

  @PlatformCan('staff.manage')
  @Post('staff')
  addStaff(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.access.addStaff(a, body);
  }

  @PlatformCan('staff.manage')
  @Post('staff/:userId/remove')
  @HttpCode(200)
  removeStaff(@Auth() a: PlatformContext, @Param('userId') id: string, @Body() body: unknown) {
    return this.access.removeStaff(a, assertUuid(id, 'userId'), body);
  }

  @PlatformCan('staff.manage')
  @Get('security')
  security(@Auth() a: PlatformContext) {
    return this.access.security(a);
  }

  @PlatformCan('staff.manage')
  @Put('security')
  setSecurity(@Auth() a: PlatformContext, @Body() body: unknown) {
    return this.access.setSecurity(a, body);
  }

  @PlatformCan('audit.read')
  @Get('audit')
  audit(@Auth() a: PlatformContext, @Query() query: unknown) {
    return this.access.audit(a, query);
  }

  @PlatformCan('money.read')
  @Get('topups')
  topups(@Auth() a: PlatformContext, @Query('status') status?: string) {
    if (status !== undefined && status !== 'open' && status !== 'done') throw badRequest('status là open hoặc done');
    return this.platform.topups(a, status ?? 'open');
  }

  @PlatformCan('money.read')
  @Get('wallets/:code')
  wallet(@Auth() a: PlatformContext, @Param('code') code: string) {
    return this.platform.wallet(a, code);
  }

  @PlatformCan('money.settle')
  @Post('topups/:id/assign')
  @HttpCode(200)
  assign(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.assign(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('money.read')
  @Get('invoices')
  invoices(@Auth() a: PlatformContext, @Query('status') status?: string) {
    if (status !== undefined && status !== 'pending' && status !== 'issued') throw badRequest('status là pending hoặc issued');
    return this.platform.invoices(a, status ?? 'pending');
  }

  @PlatformCan('money.read')
  @Get('invoices/summary')
  invoiceSummary(@Auth() a: PlatformContext) {
    return this.platform.invoiceSummary(a);
  }

  @PlatformCan('money.settle')
  @Post('invoices/:id/revise')
  @HttpCode(200)
  revise(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.revise(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('money.settle')
  @Post('invoices/:id/issue')
  @HttpCode(200)
  issue(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.issue(a, assertUuid(id, 'id'), body);
  }

  @PlatformCan('money.settle')
  @Post('topups/:id/close')
  @HttpCode(200)
  close(@Auth() a: PlatformContext, @Param('id') id: string, @Body() body: unknown) {
    return this.platform.close(a, assertUuid(id, 'id'), body);
  }
}
