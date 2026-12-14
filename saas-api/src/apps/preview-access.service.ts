import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { AuthOptions } from '../auth/auth.service';
import { ApiError, notFound } from '../common/errors';
import { AUTH_OPTIONS } from '../tokens';
import { verifyPreviewToken } from './preview-token';

/** Chỉ cho phép đọc bản xem thử của đúng app, đúng cửa hàng đang hoạt động. */
@Injectable()
export class PreviewAccessService {
  constructor(@Inject(AUTH_OPTIONS) private readonly auth: AuthOptions) {}

  async readDraft(c: PoolClient, merchantId: string, token: unknown) {
    const appId = verifyPreviewToken(this.auth.jwtSecret, token, merchantId, this.auth.now?.() ?? new Date());
    if (!appId) throw new ApiError(HttpStatus.UNAUTHORIZED, 'PREVIEW_EXPIRED', 'Mã xem thử đã hết hạn. Tạo lại mã trong Portal.');
    const result = await c.query(
      `SELECT m.id AS merchant_id, m.name, a.id AS app_id, d.config
       FROM merchants m
       JOIN apps a ON a.merchant_id = m.id AND a.id = $2 AND a.kind = 'miniapp'
       JOIN app_drafts d ON d.app_id = a.id
       WHERE m.id = $1 AND m.status = 'active'`,
      [merchantId, appId],
    );
    if (!result.rowCount) throw notFound('Cửa hàng không tồn tại');
    return result.rows[0];
  }
}
