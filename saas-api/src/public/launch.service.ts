import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { ApiError, notFound } from '../common/errors';
import { AUTH_OPTIONS, RUNTIME_VERSION } from '../tokens';
import type { AuthOptions } from '../auth/auth.service';
import { verifyPreviewToken } from '../apps/preview-token';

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
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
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
    const appId = verifyPreviewToken(this.auth.jwtSecret, token, merchantId, this.auth.now?.() ?? new Date());
    if (!appId) throw new ApiError(HttpStatus.UNAUTHORIZED, 'PREVIEW_EXPIRED', 'Mã xem thử đã hết hạn. Tạo lại mã trong Portal.');
    const row = await this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT m.id AS merchant_id, m.name, a.id AS app_id, d.config
         FROM merchants m
         JOIN apps a ON a.merchant_id = m.id AND a.id = $2
         JOIN app_drafts d ON d.app_id = a.id
         WHERE m.id = $1 AND m.status = 'active'`,
        [merchantId, appId],
      );
      return r.rows[0];
    });
    if (!row) throw notFound('Cửa hàng không tồn tại');
    return {
      merchant: { id: row.merchant_id, name: row.name },
      app: { id: row.app_id, releaseVersion: 0 },
      runtimeVersion: this.runtimeVersion,
      config: row.config,
      preview: true,
    };
  }
}
