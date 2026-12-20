import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Put, UseGuards } from '@nestjs/common';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles, BuilderWrite, VerifiedEmail } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { AppsService } from './apps.service';

/**
 * Manage API cho chủ shop (Portal/Builder). Cần đăng nhập + header x-merchant-id.
 * STAFF chỉ xem; OWNER/ADMIN được sửa nháp, phát hành, rollback. Phát hành và rollback (đổi thứ khách thấy) cần email đã xác minh.
 */
@Controller('v1/manage/apps/:appId')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class AppsController {
  constructor(private readonly apps: AppsService) {}

  @Get('draft')
  getDraft(@Auth() a: AuthContext, @Param('appId') appId: string) {
    return this.apps.getDraft(a.merchantId!, assertUuid(appId, 'appId'));
  }

  @Put('draft')
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  saveDraft(@Auth() a: AuthContext, @Param('appId') appId: string, @Body() body: unknown) {
    return this.apps.saveDraft(a.merchantId!, assertUuid(appId, 'appId'), body);
  }

  @Post('releases')
  @HttpCode(201)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  @VerifiedEmail()
  publish(@Auth() a: AuthContext, @Param('appId') appId: string, @Body() body: unknown) {
    return this.apps.publish(a.merchantId!, a.userId, assertUuid(appId, 'appId'), body);
  }

  @Get('releases')
  list(@Auth() a: AuthContext, @Param('appId') appId: string) {
    return this.apps.listReleases(a.merchantId!, assertUuid(appId, 'appId'));
  }

  /** Cấu hình của một phiên bản (Portal dùng để so bản nháp với bản khách đang thấy trước khi xuất bản). */
  @Get('releases/:version')
  release(@Auth() a: AuthContext, @Param('appId') appId: string, @Param('version', ParseIntPipe) version: number) {
    return this.apps.getRelease(a.merchantId!, assertUuid(appId, 'appId'), version);
  }

  /** Mã xem thử bản nháp trên điện thoại (quét QR). Trả về token ngắn hạn, không lưu DB. */
  @Post('preview-token')
  @HttpCode(200)
  @MerchantRoles('OWNER', 'ADMIN')
  previewToken(@Auth() a: AuthContext, @Param('appId') appId: string) {
    return this.apps.createPreviewToken(a.merchantId!, assertUuid(appId, 'appId'));
  }

  @Post('releases/:version/rollback')
  @HttpCode(200)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  @VerifiedEmail()
  rollback(@Auth() a: AuthContext, @Param('appId') appId: string, @Param('version', ParseIntPipe) version: number, @Body() body: unknown) {
    return this.apps.rollback(a.merchantId!, a.userId, assertUuid(appId, 'appId'), version, body);
  }
}
