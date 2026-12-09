import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { AlertsService } from './alerts.service';

/** Email báo đơn: ai quản lý shop xem được; chỉ chủ shop đổi nơi gửi, nơi nhận. */
@Controller('v1/manage/alerts')
@UseGuards(AuthGuard)
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  @MerchantRoles('OWNER', 'ADMIN')
  settings(@Auth() a: AuthContext) {
    return this.alerts.settings(a.merchantId!);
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
