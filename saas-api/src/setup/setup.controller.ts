import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import type { SetupStatus } from '@saas/schema';
import { Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { SetupService } from './setup.service';

@Controller('v1/manage/setup')
@UseGuards(AuthGuard)
@MerchantRoles('OWNER', 'ADMIN')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  @Get()
  status(@Auth() a: AuthContext): Promise<SetupStatus> {
    return this.setup.status(a.merchantId!);
  }

  @Put()
  setVisibility(@Auth() a: AuthContext, @Body() body: unknown): Promise<{ hidden: boolean }> {
    return this.setup.setVisibility(a.merchantId!, body);
  }
}
