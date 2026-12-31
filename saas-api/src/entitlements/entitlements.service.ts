import { featureFlags } from '../common/features';
import type { FeatureFlags, FeatureKey, FeatureLockReasons } from '@saas/schema';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { ApiError } from '../common/errors';
import { DbService } from '../db/db.service';
import { AUTH_OPTIONS, MEDIA_OPTIONS } from '../tokens';
import type { AuthOptions } from '../auth/auth.service';

export const CONTENT_KINDS_LIMITED = ['banner', 'service', 'promotion', 'post', 'category', 'product', 'branch'] as const;
export type LimitKey = 'storage_bytes' | `items.${(typeof CONTENT_KINDS_LIMITED)[number]}`;

/** Phần kho ảnh dành cho ảnh phản ánh (BR-075). */
export const FEEDBACK_STORAGE_SHARE = 0.2;

/** Tên hiển thị và cách đếm mức đã dùng của từng hạn mức. */
export const LIMITS: Record<LimitKey, { label: string; unit: 'bytes' | 'count'; used: string }> = {
  storage_bytes: { label: 'Dung lượng ảnh', unit: 'bytes', used: 'SELECT coalesce(sum(size_bytes), 0)::bigint AS n FROM media' },
  'items.banner': { label: 'Banner', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'banner'` },
  'items.service': { label: 'Dịch vụ', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'service'` },
  'items.promotion': { label: 'Ưu đãi', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'promotion'` },
  'items.post': { label: 'Tin tức', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'post'` },
  'items.category': { label: 'Danh mục', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'category'` },
  'items.product': { label: 'Sản phẩm', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'product' AND trashed_at IS NULL` },
  'items.branch': { label: 'Chi nhánh', unit: 'count', used: `SELECT count(*)::bigint AS n FROM content_items WHERE kind = 'branch'` },
};
export const LIMIT_KEYS = Object.keys(LIMITS) as LimitKey[];

export interface EntitlementRow {
  key: LimitKey;
  label: string;
  unit: 'bytes' | 'count';
  /** Giới hạn hiện hành = gói + quyền lợi còn hạn. */
  quota: number;
  used: number;
  /** Phần cộng thêm từ quyền lợi và ngày hết hạn gần nhất của phần đó. */
  extra: number;
  extraExpiresAt: string | null;
}

/** Một quyền lợi còn hạn (tiện ích đã nhận, khuyến mãi). */
export interface GrantRow {
  key: LimitKey;
  label: string;
  unit: 'bytes' | 'count';
  quota: number;
  source: string;
  expiresAt: string | null;
}

export interface EntitlementSummary {
  features: FeatureFlags;
  lockReasons: FeatureLockReasons;
  /** Tính năng đã tắt mà cửa hàng còn việc dở: Portal cho mở trang tới khi xử lý xong (S588). */
  pending: FeatureKey[];
  /** `expiresAt` null = không hết hạn; `locked` = đã hết hạn, Builder bị khóa mềm. */
  plan: { key: string; name: string; expiresAt: string | null; locked: boolean };
  limits: EntitlementRow[];
  grants: GrantRow[];
}

/** Việc dở của từng tính năng. RLS giới hạn theo cửa hàng. */
const unfinished = (now: Date): [FeatureKey, string, unknown[]][] => [
  ['members', `(SELECT 1 FROM merchant_members WHERE merchant_id = current_merchant_id() OFFSET 1)
    UNION ALL SELECT 1 FROM merchant_invites WHERE merchant_id = current_merchant_id()
      AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $1`, [now]],
  ['bookings', "SELECT 1 FROM bookings WHERE status IN ('new', 'confirmed')", []],
  ['vouchers', 'SELECT 1 FROM vouchers WHERE stopped_at IS NULL AND ends_at > $1', [now]],
  ['feedback', "SELECT 1 FROM feedback_tickets WHERE status IN ('new', 'in_progress')", []],
  ['dossiers', "SELECT 1 FROM dossiers WHERE status NOT IN ('returned', 'rejected')", []],
];

@Injectable()
export class EntitlementsService {
  private readonly override: Partial<Record<LimitKey, number>>;

  constructor(
    private readonly db: DbService,
    @Inject(AUTH_OPTIONS) private readonly auth: AuthOptions,
    @Optional() @Inject(MEDIA_OPTIONS) media?: { quotaBytes?: number },
  ) {
    // Chỉ để test đặt nhanh hạn mức nhỏ; production không truyền nên gói trong DB quyết định.
    this.override = media?.quotaBytes ? { storage_bytes: media.quotaBytes } : {};
  }

  private now(): Date {
    return this.auth.now?.() ?? new Date();
  }

  /** Giới hạn hiện hành của một khóa, trong transaction đang mở (RLS đã đặt shop). */
  async limit(c: PoolClient, key: LimitKey): Promise<number> {
    return (await this.limits(c))[key].quota;
  }

  private async limits(c: PoolClient): Promise<Record<LimitKey, { quota: number; extra: number; extraExpiresAt: string | null }>> {
    // Đọc gói và phần bù cùng lúc để không cộng nhầm khi Own vừa đổi mức.
    const grants = await c.query(
      `SELECT p.limits, g.key, g.extra, g.expires FROM merchants m JOIN plans p ON p.key = m.plan_key
       LEFT JOIN (SELECT key, sum(quota)::bigint AS extra, max(expires_at) AS expires
                  FROM entitlements WHERE expires_at IS NULL OR expires_at > $1 GROUP BY key) g ON true
       WHERE m.id = current_merchant_id()`,
      [this.now()],
    );
    const base = (grants.rows[0]?.limits ?? {}) as Record<string, number>;
    const extra = new Map(grants.rows.map((r) => [r.key as string, { n: Number(r.extra), at: r.expires ? new Date(r.expires).toISOString() : null }]));
    const out = {} as Record<LimitKey, { quota: number; extra: number; extraExpiresAt: string | null }>;
    for (const k of LIMIT_KEYS) {
      const e = extra.get(k);
      out[k] = { quota: (this.override[k] ?? base[k] ?? 0) + (e?.n ?? 0), extra: e?.n ?? 0, extraExpiresAt: e?.at ?? null };
    }
    return out;
  }

  /** Hạn mức ghi trong một gói, đủ mọi khóa. */
  planLimits(limits: Record<string, number>): Record<LimitKey, number> {
    return Object.fromEntries(LIMIT_KEYS.map((k) => [k, limits[k] ?? 0])) as Record<LimitKey, number>;
  }

  /** Mục đang dùng vượt mức nếu cửa hàng chuyển sang gói `planKey`, đã tính tiện ích còn hạn. */
  async over(c: PoolClient, planKey: string): Promise<Pick<EntitlementRow, 'key' | 'label' | 'unit' | 'used' | 'quota'>[]> {
    const plan = this.planLimits((await c.query('SELECT limits FROM plans WHERE key = $1', [planKey])).rows[0].limits);
    const now = await this.limits(c);
    const rows = [];
    for (const key of LIMIT_KEYS) {
      const quota = plan[key] + now[key].extra;
      const used = Number((await c.query(LIMITS[key].used)).rows[0].n);
      if (used > quota) rows.push({ key, label: LIMITS[key].label, unit: LIMITS[key].unit, used, quota });
    }
    return rows;
  }

  async hasRoom(c: PoolClient, key: LimitKey, adding = 1): Promise<boolean> {
    const quota = await this.limit(c, key);
    return Number((await c.query(LIMITS[key].used)).rows[0].n) + adding <= quota;
  }

  /** Báo lỗi nếu thêm `adding` đơn vị thì vượt hạn mức. Gọi sau khi đã khóa dòng shop khi cần chặn chạy song song. */
  async assertRoom(c: PoolClient, key: LimitKey, adding = 1): Promise<void> {
    if (await this.hasRoom(c, key, adding)) return;
    if (key === 'storage_bytes') throw new ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'QUOTA_EXCEEDED', 'Đã hết dung lượng lưu ảnh của cửa hàng');
    throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'LIMIT_REACHED', `Tối đa ${await this.limit(c, key)} ${LIMITS[key].label.toLowerCase()} cho cửa hàng này`);
  }

  /** Ảnh phản ánh do người lạ gửi: chỉ được chiếm một phần kho, để không ai làm đầy kho ảnh của cửa hàng. Gọi sau khi đã khóa dòng shop. */
  async hasFeedbackRoom(c: PoolClient, bytes: number): Promise<boolean> {
    const quota = await this.limit(c, 'storage_bytes');
    const used = Number((await c.query("SELECT coalesce(sum(size_bytes), 0)::bigint AS n FROM media WHERE source = 'feedback'")).rows[0].n);
    return used + bytes <= quota * FEEDBACK_STORAGE_SHARE;
  }

  summary(merchantId: string): Promise<EntitlementSummary> {
    return this.db.withMerchant(merchantId, async (c) => {
      const now = this.now();
      const plan = await c.query(
        `SELECT p.key, p.name, m.plan_expires_at, shop_feature_overrides() AS features,
                shop_feature_lock_reasons() AS lock_reasons
         FROM merchants m JOIN plans p ON p.key = m.plan_key WHERE m.id = $1`,
        [merchantId],
      );
      const p = plan.rows[0];
      const expiresAt: Date | null = p?.plan_expires_at ?? null;
      const g = await c.query(
        'SELECT key, quota, source, expires_at FROM entitlements WHERE expires_at IS NULL OR expires_at > $1 ORDER BY expires_at NULLS LAST, created_at',
        [now],
      );
      const grants: GrantRow[] = g.rows
        .filter((r) => (LIMIT_KEYS as string[]).includes(r.key))
        .map((r) => ({
          key: r.key,
          label: LIMITS[r.key as LimitKey].label,
          unit: LIMITS[r.key as LimitKey].unit,
          quota: Number(r.quota),
          source: r.source,
          expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
        }));
      const lim = await this.limits(c);
      const limits: EntitlementRow[] = [];
      for (const k of LIMIT_KEYS) {
        limits.push({
          key: k,
          label: LIMITS[k].label,
          unit: LIMITS[k].unit,
          quota: lim[k].quota,
          used: Number((await c.query(LIMITS[k].used)).rows[0].n),
          extra: lim[k].extra,
          extraExpiresAt: lim[k].extraExpiresAt,
        });
      }
      const features = featureFlags(p.features);
      const pending: FeatureKey[] = [];
      for (const [key, sql, params] of unfinished(now)) {
        if (!features[key] && (await c.query(`SELECT EXISTS (${sql}) AS yes`, params)).rows[0].yes) pending.push(key);
      }
      return {
        features,
        lockReasons: p.lock_reasons,
        pending,
        plan: { key: p?.key ?? 'free', name: p?.name ?? 'Miễn phí', expiresAt: expiresAt ? expiresAt.toISOString() : null, locked: !!expiresAt && expiresAt <= now },
        limits,
        grants,
      };
    });
  }
}
