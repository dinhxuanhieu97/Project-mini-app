import type { Response } from 'express';
import { Controller, Get, Header, Query, Res } from '@nestjs/common';
import { assertUuid } from '../common/errors';
import { SalesSettingsService } from '../platform/sales-settings.service';
import { LaunchService } from './launch.service';
import { ShareCardService } from './share-card.service';

/** Public API: Mini App gọi khi khởi động. Có `preview` thì trả bản nháp (mã xem thử còn hạn), không thì bản đã phát hành. */
@Controller('v1/public')
export class PublicController {
  constructor(
    private readonly launchService: LaunchService,
    private readonly shareCardService: ShareCardService,
    private readonly sales: SalesSettingsService,
  ) {}

  @Get('sales-info')
  @Header('Cache-Control', 'public, max-age=60')
  salesInfo() {
    return this.sales.publicInfo();
  }

  /** Thẻ meta của link bản web, nginx của saas-runtime chèn vào trang (S479). Mã sai cũng trả `200` thẻ mặc định. */
  @Get('share-card')
  @Header('Content-Type', 'text/html; charset=utf-8')
  shareCard(@Query('merchantId') merchantId: unknown) {
    return this.shareCardService.html(merchantId);
  }

  @Get('miniapp-launch')
  launch(@Query('merchantId') raw: unknown, @Query('preview') preview: unknown, @Res({ passthrough: true }) res: Response) {
    if (preview !== undefined) res.set('Cache-Control', 'no-store');
    const merchantId = assertUuid(raw, 'merchantId');
    return preview !== undefined ? this.launchService.draft(merchantId, preview) : this.launchService.published(merchantId);
  }
}
