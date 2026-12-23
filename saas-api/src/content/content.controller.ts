import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, MerchantRoles, BuilderWrite } from '../auth/auth.guard';
import { assertUuid } from '../common/errors';
import { ContentService, assertKind } from './content.service';
import { MediaService } from './media.service';

/** CMS của chủ shop. STAFF chỉ xem; OWNER/ADMIN được thêm, sửa, xóa, tải ảnh. */
@Controller('v1/manage')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class ContentController {
  constructor(
    private readonly content: ContentService,
    private readonly media: MediaService,
  ) {}

  @Get('content/:kind')
  list(@Auth() a: AuthContext, @Param('kind') kind: string) {
    return this.content.list(a.merchantId!, assertKind(kind));
  }

  @Post('content/:kind')
  @HttpCode(201)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  create(@Auth() a: AuthContext, @Param('kind') kind: string, @Body() body: unknown) {
    return this.content.create(a.merchantId!, assertKind(kind), body);
  }

  @Put('content/:kind/:id')
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  update(@Auth() a: AuthContext, @Param('kind') kind: string, @Param('id') id: string, @Body() body: unknown) {
    return this.content.update(a.merchantId!, assertKind(kind), assertUuid(id, 'id'), body);
  }

  @Delete('content/:kind/:id')
  @HttpCode(204)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  remove(@Auth() a: AuthContext, @Param('kind') kind: string, @Param('id') id: string) {
    return this.content.remove(a.merchantId!, assertKind(kind), assertUuid(id, 'id'));
  }

  @Get('products/trash')
  trash(@Auth() a: AuthContext) {
    return this.content.trash(a.merchantId!);
  }

  @Put('products/:id/status')
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  setStatus(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.content.setStatus(a.merchantId!, assertUuid(id, 'id'), body);
  }

  @Put('products/:id/stock')
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  setStock(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    return this.content.setStock(a.merchantId!, assertUuid(id, 'id'), body);
  }

  @Get('media')
  listMedia(@Auth() a: AuthContext) {
    return this.media.list(a.merchantId!);
  }

  @Post('media')
  @HttpCode(201)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  upload(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.media.upload(a.merchantId!, body);
  }

  @Delete('media/:mediaId')
  @HttpCode(204)
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  deleteMedia(@Auth() a: AuthContext, @Param('mediaId') mediaId: string) {
    return this.media.deleteMedia(a.merchantId!, assertUuid(mediaId, 'mediaId'));
  }

  @Post('media/cleanup')
  @BuilderWrite()
  @MerchantRoles('OWNER', 'ADMIN')
  cleanupMedia(@Auth() a: AuthContext, @Query('dryRun') dryRun?: string) {
    return this.media.cleanup(a.merchantId!, dryRun !== 'false');
  }
}

@Controller('v1/public')
export class PublicContentController {
  constructor(
    private readonly content: ContentService,
    private readonly media: MediaService,
  ) {}

  @Get('content')
  list(@Query('merchantId') merchantId: unknown, @Query('preview') preview: unknown, @Res({ passthrough: true }) res: Response) {
    if (preview !== undefined) res.set('Cache-Control', 'no-store');
    return this.content.publicContent(assertUuid(merchantId, 'merchantId'), preview);
  }

  @Get('posts/:id')
  post(@Query('merchantId') merchantId: unknown, @Param('id') id: string, @Query('preview') preview: unknown, @Res({ passthrough: true }) res: Response) {
    if (preview !== undefined) res.set('Cache-Control', 'no-store');
    return this.content.publicPost(assertUuid(merchantId, 'merchantId'), assertUuid(id, 'id'), preview);
  }

  @Get('products/:id')
  product(@Query('merchantId') merchantId: unknown, @Param('id') id: string, @Query('preview') preview: unknown, @Res({ passthrough: true }) res: Response) {
    if (preview !== undefined) res.set('Cache-Control', 'no-store');
    return this.content.publicProduct(assertUuid(merchantId, 'merchantId'), assertUuid(id, 'id'), preview);
  }

  @Get('media/:merchantId/:mediaId')
  async file(@Param('merchantId') merchantId: string, @Param('mediaId') mediaId: string, @Res() res: Response) {
    const f = await this.media.read(assertUuid(merchantId, 'merchantId'), assertUuid(mediaId, 'mediaId'));
    res.set({
      'Content-Type': f.type,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      // Ảnh không đổi nội dung theo id, nhưng cache ngắn để shop bị tạm ngưng ngừng phục vụ sớm.
      'Cache-Control': 'public, max-age=3600',
    });
    res.send(f.data);
  }
}
