import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { AuthOptions } from '../auth/auth.service';
import { AuthService } from '../auth/auth.service';
import { ApiError, badRequest, emailNotVerified } from '../common/errors';
import { DbService } from '../db/db.service';
import { AUTH_OPTIONS, PLANS_ON_SALE } from '../tokens';
import { CREDIT_VND, WalletService, type TopupInfo } from '../wallet/wallet.service';
import { addonGone } from './addons.service';

export type AddonOrderStatus = 'pending' | 'done' | 'cancelled' | 'replaced' | 'expired' | 'price_changed' | 'addon_gone' | 'failed';

export interface AddonOrderView {
  id: string;
  addonKey: string;
  name: string;
  status: AddonOrderStatus;
  priceCredit: number;
  months: number;
  balanceCredit: number;
  /** Còn phải trả ngay lúc này: giá trừ số dư. */
  remainingVnd: number;
  /** Đã nhận được kể từ lúc bấm mua; lớn hơn 0 mà đơn vẫn chờ là trả thiếu. */
  receivedVnd: number;
  expiresAt: string;
  /** Chỉ có khi `done`: tiện ích dùng được tới lúc này. */
  grantedUntil: string | null;
  /** Chỉ có khi còn thiếu tiền và người xem đã xác minh email. */
  payment: TopupInfo | null;
}

/** Mua ngay trả `grantedUntil`; các lượt gắn với một đơn trả `order`. */
export interface AddonOrderOpened {
  grantedUntil: string | null;
  order: AddonOrderView | null;
}

const Input = z.object({
  priceCredit: z.number().int().min(0),
  requestId: z.string().uuid().optional(),
  paymentMethod: z.enum(['wallet', 'bank', 'pending-wallet']).optional(),
  pendingOrderId: z.string().uuid().optional(),
}).refine((input) => Boolean(input.pendingOrderId) === (input.paymentMethod === 'pending-wallet'));
/** Kết quả của đơn đã đóng còn được nhắc trong bấy nhiêu ngày. */
const SHOWN_DAYS = 7;
const iso = (d: unknown) => new Date(d as string).toISOString();

/** Mua tiện ích trả bằng chuyển khoản: đơn chờ tiền, tiền về ví thì DB tự mua (ADR-008). */
@Injectable()
export class AddonOrdersService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly wallet: WalletService,
    @Inject(AUTH_OPTIONS) private readonly authOpts: AuthOptions,
    @Inject(PLANS_ON_SALE) private readonly plansOnSale: boolean,
  ) {}

  async open(merchantId: string, userId: string, key: string, body: unknown): Promise<AddonOrderOpened> {
    const input = Input.safeParse(body);
    if (!input.success) throw badRequest(input.error.issues[0]?.path[0] === 'priceCredit' ? 'Giá tiện ích không hợp lệ' : 'Dữ liệu không hợp lệ');
    const verified = await this.auth.emailVerified(userId);
    return this.db.withMerchant(merchantId, async (c) => {
      if (!this.plansOnSale && (await c.query('SELECT 1 FROM addons WHERE key = $1 AND plan_key IS NOT NULL', [key])).rowCount) {
        throw new ApiError(HttpStatus.CONFLICT, 'PLANS_NOT_ON_SALE', 'Gói trả phí chưa mở bán. Vui lòng quay lại sau.');
      }
      const account = await this.wallet.receivingAccount(c);
      try {
        const now = this.authOpts.now?.() ?? new Date();
        if (input.data.pendingOrderId) {
          await c.query('SELECT addon_order_pay_from_wallet($1, $2, $3, $4)', [
            input.data.pendingOrderId, key, input.data.priceCredit, now,
          ]);
          return { grantedUntil: null, order: await this.latest(c, verified, input.data.pendingOrderId) };
        }
        const r = await c.query('SELECT order_id, granted_until FROM addon_order_open($1, $2, $3, $4, $5, $6)', [
          key, input.data.priceCredit, now, verified && !!account, input.data.requestId, input.data.paymentMethod,
        ]);
        const { order_id: id, granted_until: until } = r.rows[0];
        return id ? { grantedUntil: null, order: await this.latest(c, verified, id) } : { grantedUntil: iso(until), order: null };
      } catch (e: any) {
        if (e?.code === 'P0002') throw addonGone();
        if (e?.code === 'CR009') throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_CHANGED', 'Ví đã đủ Credit. Bạn chưa bị trừ tiền. Nếu muốn dùng ví, hãy bấm Mua.');
        if (e?.code === 'CR008') throw new ApiError(HttpStatus.CONFLICT, 'REQUEST_REUSED', 'Mã này đã dùng để mua món khác. Vui lòng thử lại.');
        if (e?.code === 'CR005') throw new ApiError(HttpStatus.CONFLICT, 'PRICE_CHANGED', 'Giá tiện ích vừa thay đổi. Xem lại giá rồi bấm Mua lần nữa.');
        if (e?.code === 'CR006') throw new ApiError(HttpStatus.CONFLICT, 'PLAN_TOO_FAR', 'Gói chỉ mua trước được tối đa 36 tháng tính từ hôm nay. Chọn thời hạn ngắn hơn, hoặc quay lại khi gói gần hết hạn.');
        if (e?.code === 'CR001') {
          if (!account) throw new ApiError(HttpStatus.CONFLICT, 'TOPUP_UNAVAILABLE', 'Nền tảng chưa mở nạp tiền nên chưa mua được tiện ích này. Vui lòng quay lại sau.');
          throw emailNotVerified('mua tiện ích');
        }
        throw e;
      }
    });
  }

  /** Đơn đang chờ tiền, hoặc kết quả của đơn gần nhất để báo cho chủ tiệm. */
  async current(merchantId: string, userId: string): Promise<{ order: AddonOrderView | null }> {
    const verified = await this.auth.emailVerified(userId);
    return this.db.withMerchant(merchantId, async (c) => ({ order: await this.latest(c, verified) }));
  }

  /** Hủy đúng đơn người dùng đang thấy. Tiền vừa về trước đó thì đơn đã xong, trả lại kết quả thật. */
  async cancel(merchantId: string, userId: string, id: string): Promise<{ order: AddonOrderView | null }> {
    const verified = await this.auth.emailVerified(userId);
    return this.db.withMerchant(merchantId, async (c) => {
      await c.query('SELECT addon_order_cancel($1)', [id]);
      return { order: await this.latest(c, verified) };
    });
  }

  private async latest(c: PoolClient, verified: boolean, id?: string): Promise<AddonOrderView | null> {
    const o = (
      await c.query(
        `SELECT o.id, o.addon_key, a.name, a.months, o.price_credit, o.due_credit, o.expires_at, o.granted_until, addon_order_state(o) AS state, w.balance, w.topup_code,
                coalesce(o.closed_at, o.expires_at) > now() - make_interval(days => ${SHOWN_DAYS}) AS recent
         FROM addon_orders o JOIN addons a ON a.key = o.addon_key JOIN wallets w ON w.merchant_id = o.merchant_id
         WHERE ($1::uuid IS NULL OR o.id = $1)
         ORDER BY o.created_at DESC, o.id DESC LIMIT 1`, [id],
      )
    ).rows[0];
    // Thử lại phải trả đúng đơn cũ, kể cả khi đã có đơn khác.
    if (!o || (!id && (!o.recent || o.state === 'cancelled' || o.state === 'replaced'))) return null;
    const balanceCredit = Number(o.balance);
    const remainingVnd = Math.max(0, Number(o.price_credit) - balanceCredit) * CREDIT_VND;
    return {
      id: o.id,
      addonKey: o.addon_key,
      name: o.name,
      status: o.state,
      priceCredit: Number(o.price_credit),
      months: o.months,
      balanceCredit,
      remainingVnd,
      receivedVnd: Math.max(0, Number(o.due_credit) * CREDIT_VND - remainingVnd),
      expiresAt: iso(o.expires_at),
      grantedUntil: o.granted_until ? iso(o.granted_until) : null,
      payment: o.state === 'pending' && verified && remainingVnd > 0 ? this.wallet.topupInfo(await this.wallet.receivingAccount(c), o.topup_code, remainingVnd) : null,
    };
  }
}
