import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { AlertsService } from './alerts.service';

/** Lịch sử cho chuông và cấu hình email của shop. */
@Controller('v1/manage/alerts')
@UseGuards(AuthGuard)
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  @MerchantRoles('OWNER', 'ADMIN')
  settings(@Auth() a: AuthContext) {
    return this.alerts.settings(a.merchantId!);
  }

  @Get('history')
  @MerchantRoles(...ALL_ROLES)
  history(@Auth() a: AuthContext) {
    return this.alerts.history(a.merchantId!);
  }

  @Put()
  @MerchantRoles('OWNER')
  save(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.alerts.save(a.merchantId!, a.userId, body);
  }

  @Post('test')
  @HttpCode(200)
  @MerchantRoles('OWNER')
  test(@Auth() a: AuthContext) {
    return this.alerts.sendTest(a.merchantId!);
  }
}
