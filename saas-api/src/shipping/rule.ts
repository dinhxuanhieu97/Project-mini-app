import type { PoolClient } from 'pg';

export interface ShippingRule {
  /** null = cửa hàng báo riêng, 0 = miễn phí. */
  fee: number | null;
  freeFrom: number | null;
  delivery: boolean;
  pickup: boolean;
}

/** Cài đặt giao hàng của cửa hàng trong ngữ cảnh hiện tại; null = chưa cài. */
export async function readShipping(c: PoolClient): Promise<ShippingRule | null> {
  const r = (await c.query('SELECT fee, free_from, delivery_enabled, pickup_enabled FROM shipping_settings')).rows[0];
  if (!r) return null;
  const money = (v: string | null) => (v === null ? null : Number(v));
  return { fee: money(r.fee), freeFrom: money(r.free_from), delivery: r.delivery_enabled, pickup: r.pickup_enabled };
}
