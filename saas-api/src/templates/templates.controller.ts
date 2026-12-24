import { Body, Controller, Delete, Get, HttpCode, Ip, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, BuilderWrite, MerchantRoles } from '../auth/auth.guard';
import { assertUuid, badRequest } from '../common/errors';
import { SampleImagesService } from './sample-images.service';
import { ShopRemovalService } from './shop-removal.service';
import { ShopsService } from './shops.service';
import { TemplatesService } from './templates.service';

/** Kho mẫu công khai: xem không cần đăng nhập. */
@Controller('v1/public/templates')
export class PublicTemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  list() {
    return this.templates.list();
  }

  @Get(':slug')
  one(@Param('slug') slug: string) {
    return this.templates.view(slug);
  }

  @Get(':slug/images/:n')
  image(@Param('slug') slug: string, @Param('n') n: string, @Query('v') v: unknown, @Req() req: Request, @Res() res: Response) {
    const index = /^\d{1,3}$/.test(n) ? Number(n) : -1;
    // Chỉ máy nói rõ nhận WebP mới được gửi WebP; `*/*` thì gửi JPEG.
    const webp = /\bimage\/webp\b/.test(req.get('accept') ?? '');
    const data = this.templates.image(slug, index, webp ? 'webp' : 'jpg');
    const current = v === this.templates.imageVersion(slug, index);
    res.vary('Accept');
    res.set({
      'Content-Type': webp ? 'image/webp' : 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cache-Control': current ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    });
    res.send(data);
  }
}

/** Người đã đăng nhập tạo thêm cửa hàng từ mẫu. Không cần ngữ cảnh shop: luôn tạo shop mới. */
@Controller('v1/manage/shops')
@UseGuards(AuthGuard)
export class ShopsController {
  constructor(
    private readonly shops: ShopsService,
    private readonly removal: ShopRemovalService,
  ) {}

  @Post()
  @HttpCode(201)
  create(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.shops.create(a.userId, body);
  }

  @Get('deleted')
  deleted(@Auth() a: AuthContext) {
    return this.removal.list(a.userId);
  }

  /** Xóa đúng cửa hàng đang thao tác: id trên đường dẫn phải trùng header x-merchant-id (BFF luôn gửi). */
  @Delete(':id')
  @MerchantRoles('OWNER')
  remove(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown, @Ip() ip: string) {
    if (id !== a.merchantId) throw badRequest('Cửa hàng không khớp');
    return this.removal.remove(a.userId, a.merchantId, body, ip);
  }

  @Post(':id/purge')
  @HttpCode(200)
  purge(@Auth() a: AuthContext, @Param('id') id: string, @Body() body: unknown, @Ip() ip: string) {
    return this.removal.purge(a.userId, assertUuid(id, 'id'), body, ip);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(@Auth() a: AuthContext, @Param('id') id: string, @Ip() ip: string) {
    return this.removal.restore(a.userId, assertUuid(id, 'id'), ip);
  }
}

/** Cửa hàng tạo từ bộ ảnh mẫu cũ: chủ shop tự quyết có đổi sang ảnh mới hay không. */
@Controller('v1/manage/sample-images')
@UseGuards(AuthGuard)
@MerchantRoles(...ALL_ROLES)
export class SampleImagesController {
  constructor(private readonly samples: SampleImagesService) {}

  @Get()
  status(@Auth() a: AuthContext) {
    return this.samples.status(a.merchantId!);
  }

  @Post()
  @HttpCode(200)
  @MerchantRoles('OWNER', 'ADMIN')
  @BuilderWrite()
  refresh(@Auth() a: AuthContext) {
    return this.samples.refresh(a.merchantId!);
  }
}
