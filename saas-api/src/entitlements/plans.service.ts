import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { ApiError, badRequest } from '../common/errors';
import { DbService } from '../db/db.service';
import { PLANS_ON_SALE } from '../tokens';
import { EntitlementsService, type LimitKey } from './entitlements.service';

export interface PlanOption {
  key: string;
  name: string;
  planKey: string;
  months: number;
  priceCredit: number;
  /** Hạn của gói nếu mua ngay bây giờ; null = vượt mức mua trước cho phép. */
  newExpiresAt: string | null;
}

export interface PlansView {
  /** false = nền tảng chưa mở bán gói: `options` rỗng. */
  onSale: boolean;
  current: { key: string; name: string; expiresAt: string | null; locked: boolean };
  plans: { key: string; name: string; limits: Record<LimitKey, number> }[];
  options: PlanOption[];
  /** Mục đang dùng nhiều hơn mức sẽ còn lại nếu về Miễn phí. Chỉ có khi gói đã hết hạn. */
  overFree: { key: LimitKey; label: string; unit: 'bytes' | 'count'; used: number; quota: number }[];
}

const ToFree = z.object({ keep: z.enum(['this', 'other']).optional() });

/** Gói trả phí của cửa hàng (BR-062). Mua và gia hạn đi qua đơn mua tiện ích, không có đường thanh toán riêng (ADR-008). */
@Injectable()
export class PlansService {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
    @Inject(PLANS_ON_SALE) private readonly onSale: boolean,
  ) {}

  view(merchantId: string): Promise<PlansView> {
    return this.db.withMerchant(merchantId, (c) => this.read(c, merchantId));
  }

  private async read(c: PoolClient, merchantId: string): Promise<PlansView> {
    const m = (
      await c.query(
        `SELECT m.plan_key, p.name, m.plan_expires_at, m.plan_expires_at IS NOT NULL AND m.plan_expires_at <= now() AS locked
         FROM merchants m JOIN plans p ON p.key = m.plan_key WHERE m.id = $1`,
        [merchantId],
      )
    ).rows[0];
    const options = this.onSale
      ? (
          await c.query(
            `SELECT a.key, a.name, a.plan_key, a.months, a.price_credit, plan_new_expiry(m.plan_key, m.plan_expires_at, a.plan_key, a.months, now()) AS new_expiry
             FROM addons a JOIN merchants m ON m.id = $1 WHERE a.active AND a.plan_key IS NOT NULL ORDER BY a.sort_order, a.key`,
            [merchantId],
          )
        ).rows
      : [];
    // Gói đang bán và gói đang dùng; gói chưa bán thì không đưa ra để so sánh.
    const shown = ['free', m.plan_key, ...options.map((o) => o.plan_key)];
    const plans = (await c.query(`SELECT key, name, limits FROM plans WHERE key = ANY ($1) ORDER BY key <> 'free', key`, [shown])).rows;
    return {
      onSale: options.length > 0,
      current: { key: m.plan_key, name: m.name, expiresAt: m.plan_expires_at ? new Date(m.plan_expires_at).toISOString() : null, locked: m.locked },
      plans: plans.map((p) => ({ key: p.key, name: p.name, limits: this.entitlements.planLimits(p.limits) })),
      options: options.map((o) => ({
        key: o.key,
        name: o.name,
        planKey: o.plan_key,
        months: o.months,
        priceCredit: Number(o.price_credit),
        newExpiresAt: o.new_expiry ? new Date(o.new_expiry).toISOString() : null,
      })),
      overFree: m.locked && m.plan_key !== 'free' ? await this.entitlements.over(c, 'free') : [],
    };
  }

  /**
   * Về gói Miễn phí sau khi hết hạn. Miễn phí chỉ có một suất xuất bản: chủ đang mở cửa hàng miễn phí khác
   * thì phải chọn giữ cửa hàng nào (`keep`), hệ thống không tự tắt cái nào.
   */
  toFree(merchantId: string, userId: string, body: unknown): Promise<PlansView> {
    const input = ToFree.safeParse(body ?? {});
    if (!input.success) throw badRequest('Dữ liệu không hợp lệ');
    const { keep } = input.data;
    return this.db.withContext({ merchantId, userId }, async (c) => {
      try {
        await c.query('SELECT shop_plan_to_free()');
      } catch (e: any) {
        if (e?.code === 'CR007') throw new ApiError(HttpStatus.CONFLICT, 'PLAN_STILL_ACTIVE', 'Gói của cửa hàng còn hạn nên chưa cần về Miễn phí. Khi hết hạn bạn mới chọn được.');
        throw e;
      }
      const others = (await c.query<{ shop_name: string; mine: boolean }>('SELECT shop_name, mine FROM other_published_shops()')).rows;
      const live = (await c.query('SELECT 1 FROM apps WHERE merchant_id = $1 AND published_release_id IS NOT NULL', [merchantId])).rowCount;
      if (others.length && live) {
        if (!keep) {
          const names = others.filter((o) => o.mine).map((o) => `“${o.shop_name}”`).join(', ') || 'khác';
          throw new ApiError(HttpStatus.CONFLICT, 'PLAN_FREE_ONE_SHOP', `Gói Miễn phí chỉ xuất bản một cửa hàng, mà bạn đang mở cả cửa hàng ${names}. Chọn cửa hàng giữ xuất bản; cửa hàng còn lại về bản nháp.`);
        }
        if (keep === 'other') await c.query('UPDATE apps SET published_release_id = NULL WHERE merchant_id = $1', [merchantId]);
        // Không phải chủ của cửa hàng kia thì không được tắt nó.
        else if (others.some((o) => !o.mine)) throw new ApiError(HttpStatus.FORBIDDEN, 'PUBLISH_LIMIT', 'Chủ cửa hàng đang có một cửa hàng khác được xuất bản. Chỉ chủ cửa hàng mới đổi được.');
        else await c.query('SELECT unpublish_other_shops()');
      }
      return this.read(c, merchantId);
    });
  }
}
