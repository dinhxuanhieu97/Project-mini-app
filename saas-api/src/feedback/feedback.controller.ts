import { RequiresFeature } from '../auth/auth.guard';
import { ArgumentsHost, Body, Catch, Controller, Get, Header, Ip, Param, Post, Put, Query, StreamableFile, UseFilters, UseGuards } from '@nestjs/common';
import { FeedbackStatus } from '@saas/schema';
import type { Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles } from '../auth/auth.guard';
import { assertUuid, badRequest } from '../common/errors';
import { FeedbackRateLimit, FeedbackService } from './feedback.service';

@Catch(FeedbackRateLimit)
class FeedbackRateLimitFilter {
  catch(error: FeedbackRateLimit, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>()
      .status(error.getStatus()).set('Retry-After', String(error.retryAfter)).json(error.getResponse());
  }
}

@Controller('v1/manage/feedback')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get()
  list(@Auth() auth: AuthContext, @Query() query: Record<string, unknown>) {
    const parsed = FeedbackStatus.optional().safeParse(query.status);
    if (!parsed.success) throw badRequest('Trạng thái phản ánh không hợp lệ');
    return this.feedback.list(auth.merchantId!, parsed.data, query);
  }

  @Get('summary')
  summary(@Auth() auth: AuthContext) {
    return this.feedback.summary(auth.merchantId!);
  }

  @Get('settings')
  settings(@Auth() auth: AuthContext) {
    return this.feedback.settings(auth.merchantId!);
  }

  @Put('settings')
  @RequiresFeature('feedback')
  @MerchantRoles('OWNER', 'ADMIN')
  saveSettings(@Auth() auth: AuthContext, @Body() body: unknown) {
    return this.feedback.saveSettings(auth.merchantId!, body);
  }

  @Put(':id')
  @MerchantRoles('OWNER', 'ADMIN')
  setStatus(@Auth() auth: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.feedback.setStatus(auth.merchantId!, auth.userId, assertUuid(id, 'id'), body);
  }

  @Get(':id/images/:imageId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@Auth() auth: AuthContext, @Param('id') id: string, @Param('imageId') imageId: string) {
    const image = await this.feedback.image(auth.merchantId!, { id: assertUuid(id, 'id') }, assertUuid(imageId, 'imageId'));
    return new StreamableFile(image.data, { type: image.type });
  }
}

@Controller('v1/public/feedback')
@UseFilters(FeedbackRateLimitFilter)
export class PublicFeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings(@Query('merchantId') merchantId: unknown) {
    return this.feedback.settings(assertUuid(merchantId, 'merchantId'), true);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  submit(@Query('merchantId') merchantId: unknown, @Ip() ip: string, @Body() body: unknown) {
    return this.feedback.submit(assertUuid(merchantId, 'merchantId'), ip, body);
  }

  @Post('images')
  upload(@Query('merchantId') merchantId: unknown, @Ip() ip: string, @Body() body: unknown) {
    return this.feedback.upload(assertUuid(merchantId, 'merchantId'), ip, body);
  }

  @Get(':clientRef')
  @Header('Cache-Control', 'private, no-store')
  receipt(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string) {
    return this.feedback.receiptByRef(assertUuid(merchantId, 'merchantId'), assertUuid(clientRef, 'clientRef'));
  }

  @Get(':clientRef/images/:imageId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@Query('merchantId') merchantId: unknown, @Param('clientRef') clientRef: string, @Param('imageId') imageId: string) {
    const image = await this.feedback.image(assertUuid(merchantId, 'merchantId'), { clientRef: assertUuid(clientRef, 'clientRef') }, assertUuid(imageId, 'imageId'));
    return new StreamableFile(image.data, { type: image.type });
  }
}
