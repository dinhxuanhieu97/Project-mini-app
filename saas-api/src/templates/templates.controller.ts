import { Body, Controller, Get, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ALL_ROLES, Auth, AuthContext, AuthGuard, BuilderWrite, MerchantRoles } from '../auth/auth.guard';
import { SampleImagesService } from './sample-images.service';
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
  image(@Param('slug') slug: string, @Param('n') n: string, @Res() res: Response) {
    const data = this.templates.image(slug, /^\d{1,3}$/.test(n) ? Number(n) : -1);
    res.set({
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cache-Control': 'public, max-age=3600',
    });
    res.send(data);
  }
}

/** Người đã đăng nhập tạo thêm cửa hàng từ mẫu. Không cần ngữ cảnh shop: luôn tạo shop mới. */
@Controller('v1/manage/shops')
@UseGuards(AuthGuard)
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  @Post()
  @HttpCode(201)
  create(@Auth() a: AuthContext, @Body() body: unknown) {
    return this.shops.create(a.userId, body);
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
