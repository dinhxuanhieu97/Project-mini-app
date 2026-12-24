import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { SetupStatus } from '@saas/schema';
import { badRequest } from '../common/errors';
import { DbService } from '../db/db.service';

const VisibilityInput = z.object({ hidden: z.boolean() }).strict();

/** Khung “Các bước bắt đầu” ở trang Tổng quan: đọc tình trạng shop và lưu ẩn/hiện. */
@Injectable()
export class SetupService {
  constructor(private readonly db: DbService) {}

  status(merchantId: string): Promise<SetupStatus> {
    return this.db.withMerchant(merchantId, async (c) => {
      // Mục mẫu được ghi cùng transaction với cửa hàng nên trùng thời điểm tạo; chủ shop lưu lại thì updated_at đổi.
      const r = await c.query(
        `SELECT
           (SELECT count(*)::int FROM content_items WHERE kind = 'service') AS "services",
           (SELECT count(*)::int FROM content_items WHERE kind = 'product' AND trashed_at IS NULL) AS "products",
           (SELECT count(*)::int FROM content_items i
             WHERE a.template_id IS NOT NULL
               AND i.staged IS DISTINCT FROM 'remove'
               AND i.created_at = m.created_at AND i.updated_at = i.created_at) AS "sampleLeft",
           a.published_release_id IS NOT NULL AS "published",
           EXISTS (SELECT 1 FROM booking_settings WHERE enabled) AS "bookingEnabled",
           (EXISTS (SELECT 1 FROM payment_accounts) OR EXISTS (SELECT 1 FROM payment_gateways WHERE retired_at IS NULL)) AS "bankAccount",
           EXISTS (SELECT 1 FROM alert_settings WHERE enabled) AS "emailEnabled",
           COALESCE(p.hidden, false) AS "hidden"
         FROM merchants m JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
         LEFT JOIN setup_preferences p ON p.merchant_id = m.id
         WHERE m.id = $1`,
        [merchantId],
      );
      return r.rows[0];
    });
  }

  async setVisibility(merchantId: string, body: unknown): Promise<{ hidden: boolean }> {
    const parsed = VisibilityInput.safeParse(body);
    if (!parsed.success) throw badRequest('Dữ liệu không hợp lệ', parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `INSERT INTO setup_preferences (merchant_id, hidden) VALUES ($1, $2)
         ON CONFLICT (merchant_id) DO UPDATE SET hidden = EXCLUDED.hidden, updated_at = now()
         RETURNING hidden`,
        [merchantId, parsed.data.hidden],
      );
      return r.rows[0];
    });
  }
}
