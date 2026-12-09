import { Injectable } from '@nestjs/common';
import { ShopProfile, type ManageProfile } from '@saas/schema';
import { badRequest } from '../common/errors';
import { MediaService } from '../content/media.service';
import { DbService } from '../db/db.service';

/** Logo, giới thiệu, hotline, giờ mở cửa của shop. Khách thấy ngay khi lưu, như các nội dung khác. */
@Injectable()
export class ProfileService {
  constructor(
    private readonly db: DbService,
    private readonly media: MediaService,
  ) {}

  get(merchantId: string): Promise<ManageProfile> {
    return this.db.withMerchant(merchantId, async (c) => this.view(merchantId, (await c.query('SELECT data FROM shop_profiles')).rows[0]?.data ?? {}));
  }

  async put(merchantId: string, body: unknown): Promise<ManageProfile> {
    const parsed = ShopProfile.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        'Thông tin cửa hàng không hợp lệ',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    return this.db.withMerchant(merchantId, async (c) => {
      // RLS chỉ cho thấy ảnh của shop mình, nên mã ảnh của shop khác cũng bị coi là không có.
      if (parsed.data.logoId && !(await c.query('SELECT 1 FROM media WHERE id = $1', [parsed.data.logoId])).rowCount) {
        throw badRequest('Thông tin cửa hàng không hợp lệ', [{ path: ['logoId'], message: 'Ảnh không tồn tại trong cửa hàng' }]);
      }
      const r = await c.query(
        `INSERT INTO shop_profiles (merchant_id, data) VALUES ($1, $2)
         ON CONFLICT (merchant_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
         RETURNING data`,
        [merchantId, parsed.data],
      );
      return this.view(merchantId, r.rows[0].data);
    });
  }

  private view(merchantId: string, p: ShopProfile): ManageProfile {
    return p.logoId ? { ...p, logoUrl: this.media.url(merchantId, p.logoId) } : p;
  }
}
