import { HttpStatus, Injectable } from '@nestjs/common';
import { NewShopInput } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { AppsService } from '../apps/apps.service';
import { ApiError, badRequest } from '../common/errors';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';
import { TemplatesService } from './templates.service';
import { shopQuota } from './shop-quota';

@Injectable()
export class ShopsService {
  constructor(
    private readonly db: DbService,
    private readonly apps: AppsService,
    private readonly templates: TemplatesService,
    private readonly media: MediaService,
  ) {}

  /**
   * Chạy fn trong một transaction để tạo cửa hàng mới (RLS đặt theo id cửa hàng đó).
   * Lỗi ở bất kỳ bước nào thì không còn dòng DB lẫn file ảnh nào.
   */
  async inNewShop<T>(userId: string, fn: (c: PoolClient, merchantId: string) => Promise<T>): Promise<T> {
    const merchantId = uuidv7();
    try {
      return await this.db.withContext({ merchantId, userId }, (c) => fn(c, merchantId));
    } catch (e) {
      await this.media.discard(merchantId);
      throw e;
    }
  }

  /** Merchant + Mini App + bản nháp + OWNER; có mẫu thì chép cả cấu hình và nội dung mẫu. */
  async setUpInTx(c: PoolClient, userId: string, merchantId: string, shopName: string, templateSlug?: string, importSample = true) {
    const postIds = templateSlug && importSample ? this.templates.newPostIds(templateSlug) : undefined;
    const { appId } = await this.apps.createMerchantInTx(c, merchantId, shopName, templateSlug ? this.templates.get(templateSlug) : undefined, postIds);
    await c.query(`INSERT INTO merchant_members (merchant_id, user_id, role) VALUES ($1, $2, 'OWNER')`, [merchantId, userId]);
    if (templateSlug && importSample) await this.templates.copyInto(c, merchantId, templateSlug, { postIds });
    return { id: merchantId, name: shopName, role: 'OWNER' as const, appId };
  }

  create(userId: string, body: unknown) {
    const r = NewShopInput.safeParse(body);
    if (!r.success) {
      throw badRequest('Dữ liệu không hợp lệ', r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    }
    this.templates.get(r.data.templateSlug);
    return this.inNewShop(userId, async (c, merchantId) => {
      const { owned, limit } = await shopQuota(c, userId);
      if (limit !== null && owned >= limit) {
        throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'SHOP_LIMIT', `Gói của bạn cho tối đa ${limit} cửa hàng`);
      }
      return this.setUpInTx(c, userId, merchantId, r.data.shopName, r.data.templateSlug, r.data.importSample);
    });
  }
}
