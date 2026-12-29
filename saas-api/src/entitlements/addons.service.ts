import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors';
import { DbService } from '../db/db.service';
import { AUTH_OPTIONS } from '../tokens';
import type { AuthOptions } from '../auth/auth.service';

export const addonGone = () => new ApiError(HttpStatus.NOT_FOUND, 'ADDON_NOT_FOUND', 'Tiện ích không tồn tại hoặc đã ngừng bán');

export interface AddonView {
  key: string;
  name: string;
  entitlementKey: string;
  quota: number;
  months: number;
  priceCredit: number;
}

@Injectable()
export class AddonsService {
  constructor(
    private readonly db: DbService,
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
  ) {}

  list(merchantId: string): Promise<AddonView[]> {
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query('SELECT key, name, entitlement_key, quota, months, price_credit FROM addons WHERE active AND plan_key IS NULL ORDER BY sort_order, key');
      return r.rows.map((x) => ({ key: x.key, name: x.name, entitlementKey: x.entitlement_key, quota: Number(x.quota), months: x.months, priceCredit: Number(x.price_credit) }));
    });
  }

  /** Mua tiện ích: trừ Credit và cấp quyền lợi có hạn trong cùng transaction. Không bán gói ở đây vì đường này không gửi kèm giá người mua đã thấy. */
  claim(merchantId: string, key: string): Promise<{ id: string; expiresAt: string }> {
    return this.db.withMerchant(merchantId, async (c) => {
      if ((await c.query('SELECT 1 FROM addons WHERE key = $1 AND plan_key IS NOT NULL', [key])).rowCount) throw addonGone();
      try {
        const r = await c.query('SELECT id, expires_at FROM claim_addon($1, $2)', [key, this.auth.now?.() ?? new Date()]);
        return { id: r.rows[0].id, expiresAt: new Date(r.rows[0].expires_at).toISOString() };
      } catch (e: any) {
        if (e?.code === 'P0002') throw addonGone();
        if (e?.code === 'CR001') {
          const balance = Number(e.detail ?? 0);
          throw new ApiError(HttpStatus.PAYMENT_REQUIRED, 'INSUFFICIENT_CREDIT', `Ví còn ${balance.toLocaleString('vi-VN')} Credit, chưa đủ để mua tiện ích này. Nạp thêm ở trang Ví Credit.`);
        }
        throw e;
      }
    });
  }
}
