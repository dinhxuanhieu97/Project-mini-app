import { Inject, Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { notFound } from '../common/errors';
import { RUNTIME_VERSION } from '../tokens';
import { PreviewAccessService } from '../apps/preview-access.service';

/**
 * Mini App gọi khi khởi động. Chỉ trả bản ĐÃ PHÁT HÀNH; bản nháp chỉ trả khi kèm mã xem thử còn hạn
 * (chủ shop quét QR, xem `preview-token.ts`).
 * Truy vấn chạy với app.merchant_id = merchantId nên RLS vẫn giới hạn đúng một merchant.
 */
@Injectable()
export class LaunchService {
  constructor(
    private readonly db: DbService,
    @Inject(RUNTIME_VERSION) private readonly runtimeVersion: number,
    private readonly previewAccess: PreviewAccessService,
  ) {}

  async published(merchantId: string) {
    const row = await this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT m.id AS merchant_id, m.name, a.id AS app_id, r.version, r.runtime_version, r.config
         FROM merchants m
         JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
         JOIN app_releases r ON r.id = a.published_release_id
         WHERE m.id = $1 AND m.status = 'active'`,
        [merchantId],
      );
      return r.rows[0];
    });
    if (!row) throw notFound('Cửa hàng chưa xuất bản hoặc không tồn tại');
    return {
      merchant: { id: row.merchant_id, name: row.name },
      app: { id: row.app_id, releaseVersion: row.version },
      runtimeVersion: this.runtimeVersion,
      config: row.config,
    };
  }

  async draft(merchantId: string, token: unknown) {
    const row = await this.db.withMerchant(merchantId, (c) => this.previewAccess.readDraft(c, merchantId, token));
    return {
      merchant: { id: row.merchant_id, name: row.name },
      app: { id: row.app_id, releaseVersion: 0 },
      runtimeVersion: this.runtimeVersion,
      config: row.config,
      preview: true,
    };
  }
}
