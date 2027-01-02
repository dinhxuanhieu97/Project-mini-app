import { Body, Controller, Req, Get, HttpCode, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { sepayAuth } from '../payments/sepay-hmac';
import { Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { badRequest } from '../common/errors';
import { BillingService } from './billing.service';
import { WalletService } from './wallet.service';

/** Ví Credit: chỉ chủ shop và quản trị viên xem (liên quan tiền). */
@Controller('v1/manage/wallet')
@UseGuards(AuthGuard)
@MerchantRoles('OWNER', 'ADMIN')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly auth: AuthService,
  ) {}

  /** Chưa xác minh email thì không có thông tin chuyển khoản (S87). */
  @Get()
  async view(@Auth() a: AuthContext, @Query('amount') amount?: string) {
    let n: number | undefined;
    if (amount !== undefined && amount !== '') {
      if (!/^\d{1,10}$/.test(amount)) throw badRequest('Số tiền không hợp lệ');
      n = Number(amount);
    }
    return this.wallet.view(a.merchantId!, n, await this.auth.emailVerified(a.userId));
  }
}

/** Thông tin xuất hóa đơn và các hóa đơn tiền nạp của shop (S84). */
@Controller('v1/manage/billing')
@UseGuards(AuthGuard)
@MerchantRoles('OWNER', 'ADMIN')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  get(@Auth() a: AuthContext) {
    return this.billing.get(a.merchantId!);
  }

  @Put()
  save(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.billing.save(a.merchantId!, body);
  }
}

@Controller('v1/public/webhooks')
export class PublicWalletController {
  constructor(private readonly wallet: WalletService) {}

  /** Trả 200 khi xử lý xong, success chỉ đúng nếu khoản này đã cộng Credit. */
  @Post('sepay-platform')
  @HttpCode(200)
  async sepay(@Body() body: unknown, @Req() req: Request) {
    const success = await this.wallet.ingest(sepayAuth(req), body);
    return { success };
  }
}
