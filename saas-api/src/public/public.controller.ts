import type { Response } from 'express';
import { Controller, Get, Query, Res } from '@nestjs/common';
import { assertUuid } from '../common/errors';
import { LaunchService } from './launch.service';

/** Public API: Mini App gọi khi khởi động. Có `preview` thì trả bản nháp (mã xem thử còn hạn), không thì bản đã phát hành. */
@Controller('v1/public')
export class PublicController {
  constructor(private readonly launchService: LaunchService) {}

  @Get('miniapp-launch')
  launch(@Query('merchantId') raw: unknown, @Query('preview') preview: unknown, @Res({ passthrough: true }) res: Response) {
    if (preview !== undefined) res.set('Cache-Control', 'no-store');
    const merchantId = assertUuid(raw, 'merchantId');
    return preview !== undefined ? this.launchService.draft(merchantId, preview) : this.launchService.published(merchantId);
  }
}
