import { Injectable } from '@nestjs/common';
import { ShippingInput, type ManageShipping } from '@saas/schema';
import type { PoolClient } from 'pg';
import { badRequest } from '../common/errors';
import { SHOWN } from '../content/content.service';
import { DbService } from '../db/db.service';
import { readShipping } from './rule';

/** Cách nhận hàng và phí giao. Khách thấy ngay khi lưu; đơn đã đặt giữ số cũ. */
@Injectable()
export class ShippingService {
  constructor(private readonly db: DbService) {}

  private async view(c: PoolClient): Promise<ManageShipping> {
    const rule = (await readShipping(c)) ?? { fee: null, freeFrom: null, delivery: true, pickup: false };
    const n = await c.query(`SELECT count(*)::int AS n FROM content_items i WHERE i.kind = 'branch' AND ${SHOWN}`);
    return { ...rule, visibleBranches: n.rows[0].n };
  }

  get(merchantId: string): Promise<ManageShipping> {
    return this.db.withMerchant(merchantId, (c) => this.view(c));
  }

  async put(merchantId: string, body: unknown): Promise<ManageShipping> {
    const parsed = ShippingInput.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        'Cài đặt giao hàng chưa đúng',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    const s = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await c.query(
        `INSERT INTO shipping_settings (merchant_id, fee, free_from, delivery_enabled, pickup_enabled) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (merchant_id) DO UPDATE SET fee = EXCLUDED.fee, free_from = EXCLUDED.free_from,
           delivery_enabled = EXCLUDED.delivery_enabled, pickup_enabled = EXCLUDED.pickup_enabled, updated_at = now()`,
        [merchantId, s.fee, s.freeFrom, s.delivery, s.pickup],
      );
      return this.view(c);
    });
  }
}
