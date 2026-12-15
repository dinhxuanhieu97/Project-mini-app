import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { Auth, AuthContext, AuthGuard, BuilderWrite, MerchantRoles } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { DraftTemplateService } from './draft-template.service';

/** Đổi mẫu cho cửa hàng đang có (S169): xem thử, đổi, quay lại. Khách chỉ thấy sau khi xuất bản. */
@Controller('v1/manage/apps/:appId/draft/template')
@UseGuards(AuthGuard)
@MerchantRoles('OWNER', 'ADMIN')
export class DraftTemplateController {
  constructor(private readonly templates: DraftTemplateService) {}

  @Post()
  @HttpCode(200)
  @BuilderWrite()
  switch(@Auth() a: AuthContext, @Param('appId') appId: string, @Body() body: unknown) {
    return this.templates.switch(a.merchantId!, assertUuid(appId, 'appId'), body);
  }

  @Post('restore')
  @HttpCode(200)
  @BuilderWrite()
  restore(@Auth() a: AuthContext, @Param('appId') appId: string, @Body() body: unknown) {
    return this.templates.restore(a.merchantId!, assertUuid(appId, 'appId'), body);
  }

  @Get(':slug')
  preview(@Auth() a: AuthContext, @Param('appId') appId: string, @Param('slug') slug: string) {
    return this.templates.preview(a.merchantId!, assertUuid(appId, 'appId'), slug);
  }
}
