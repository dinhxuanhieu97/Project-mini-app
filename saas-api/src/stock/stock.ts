/**
 * Tồn kho (S194, BR-081). Số còn là số bán được: trừ lúc đặt, cộng lại lúc hủy, trong cùng transaction với đơn.
 * Thứ tự khóa cố định để không khóa chéo: sản phẩm (hoặc đơn) trước, rồi các dòng tồn theo id tăng dần.
 */
import { requireFeature } from '../common/features';
import { HttpStatus } from '@nestjs/common';
import { MAX_QUANTITY, type StockInput, type StockLevel } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { ApiError, badRequest } from '../common/errors';

interface Variant {
  id: string;
  name: string;
}
interface Line {
  productId: string;
  variantId: string | null;
  variant: string | null;
  name: string;
  quantity: number;
}

const keyOf = (productId: string, variantId: string | null) => `${productId}:${variantId ?? ''}`;

/** Số còn theo sản phẩm, xếp theo thứ tự biến thể. Sản phẩm không theo dõi thì không có trong Map. */
export async function readStock(c: PoolClient, products: { id: string; variants?: Variant[] }[]): Promise<Map<string, StockLevel[]>> {
  const { rows } = await c.query<{ product_id: string; variant_id: string | null; quantity: number }>(
    'SELECT product_id, variant_id, quantity FROM stock_levels WHERE product_id = ANY($1::uuid[])',
    [products.map((p) => p.id)],
  );
  const found = new Map(rows.map((r) => [keyOf(r.product_id, r.variant_id), r.quantity]));
  const out = new Map<string, StockLevel[]>();
  for (const p of products) {
    const levels = (p.variants?.length ? p.variants.map((v) => v.id) : [null]).flatMap((variantId) => {
      const quantity = found.get(keyOf(p.id, variantId));
      return quantity === undefined ? [] : [{ variantId, quantity }];
    });
    if (levels.length) out.set(p.id, levels);
  }
  return out;
}

/** Phần tồn kho khách nhận được. */
export function publicStock(levels: StockLevel[] | undefined): { stock?: number; variantStock?: Record<string, number> } {
  if (!levels) return {};
  const shown = (l: StockLevel) => Math.min(l.quantity, MAX_QUANTITY);
  const single = levels.find((l) => l.variantId === null);
  return single ? { stock: shown(single) } : { variantStock: Object.fromEntries(levels.map((l) => [l.variantId, shown(l)])) };
}

const changed = (what: string) => new ApiError(HttpStatus.CONFLICT, 'STOCK_CHANGED', `${what} Kiểm tra lại số còn rồi lưu.`);

/**
 * Ghi tồn kho của một sản phẩm; nơi gọi phải đang giữ khóa dòng sản phẩm. Dòng của biến thể đã bỏ luôn được dọn.
 * Không có `input` thì chỉ dọn, số còn giữ nguyên.
 */
export async function saveStock(c: PoolClient, merchantId: string, productId: string, variants: Variant[], input?: StockInput): Promise<void> {
  const { rows } = await c.query<{ id: string; variant_id: string | null; quantity: number }>(
    'SELECT id, variant_id, quantity FROM stock_levels WHERE product_id = $1 ORDER BY id FOR UPDATE',
    [productId],
  );
  // Đang theo dõi thì sửa số và biến thể bình thường; chỉ chặn bật mới (BR-A10).
  if (input?.track && !rows.length) await requireFeature(c, 'stock', true);
  const names = new Map<string | null, string | null>(variants.length ? variants.map((v) => [v.id, v.name]) : [[null, null]]);
  const drop = rows.filter((r) => input?.track === false || !names.has(r.variant_id)).map((r) => r.id);
  if (drop.length) await c.query('DELETE FROM stock_levels WHERE id = ANY($1::uuid[])', [drop]);
  if (!input?.track) return;

  const current = new Map(rows.filter((r) => !drop.includes(r.id)).map((r) => [r.variant_id, r]));
  for (const { variantId, quantity, seen } of input.levels) {
    if (!names.has(variantId)) throw changed('Các lựa chọn của sản phẩm vừa thay đổi.');
    const row = current.get(variantId);
    const name = names.get(variantId);
    if (!row) {
      if (seen !== null) throw changed('Sản phẩm vừa được tắt theo dõi số lượng.');
      await c.query('INSERT INTO stock_levels (id, merchant_id, product_id, variant_id, quantity) VALUES ($1, $2, $3, $4, $5)', [uuidv7(), merchantId, productId, variantId, quantity]);
    } else if (quantity !== seen && quantity !== row.quantity) {
      // Có đơn mới hoặc người khác vừa sửa: ghi đè sẽ làm mất phần vừa trừ.
      if (seen !== row.quantity) throw changed(`Số lượng vừa thay đổi, hiện còn ${row.quantity}${name ? ` (${name})` : ''}.`);
      await c.query('UPDATE stock_levels SET quantity = $2, updated_at = now() WHERE id = $1', [row.id, quantity]);
    }
  }
  const given = new Set(input.levels.map((l) => l.variantId));
  const missing = [...names].filter(([id]) => !given.has(id) && !current.has(id)).map(([, name]) => name);
  if (missing.length) throw badRequest('Nội dung không hợp lệ', [{ path: ['stock', 'levels'], message: `Nhập số còn của: ${missing.join(', ')}` }]);
}

/** Khóa các dòng tồn của sản phẩm theo đúng thứ tự trước khi xóa sản phẩm (xóa dây chuyền không theo thứ tự nào). */
export async function lockStock(c: PoolClient, productId: string): Promise<void> {
  await c.query('SELECT 1 FROM stock_levels WHERE product_id = $1 ORDER BY id FOR UPDATE', [productId]);
}

/**
 * Kiểm giỏ hàng còn đủ hàng và trả mã dòng tồn của từng món (null: không theo dõi).
 * `hold` khóa các dòng tới hết transaction, để đơn khác phải chờ rồi mới thấy số mới.
 */
export async function checkStock(c: PoolClient, lines: Line[], hold: boolean): Promise<(string | null)[]> {
  const { rows } = await c.query<{ id: string; product_id: string; variant_id: string | null; quantity: number }>(
    `SELECT id, product_id, variant_id, quantity FROM stock_levels WHERE product_id = ANY($1::uuid[]) ORDER BY id ${hold ? 'FOR UPDATE' : ''}`,
    [lines.map((l) => l.productId)],
  );
  const levels = new Map(rows.map((r) => [keyOf(r.product_id, r.variant_id), r]));
  const wanted = new Map<string, number>();
  for (const l of lines) wanted.set(keyOf(l.productId, l.variantId), (wanted.get(keyOf(l.productId, l.variantId)) ?? 0) + l.quantity);

  const short = lines.flatMap((l, n) => {
    const key = keyOf(l.productId, l.variantId);
    const left = levels.get(key)?.quantity;
    return left === undefined || wanted.get(key)! <= left ? [] : [{ n, left: Math.min(left, MAX_QUANTITY), name: `"${l.name}${l.variant ? ` (${l.variant})` : ''}"` }];
  });
  if (short.length) {
    const said = short.slice(0, 3).map((s) => `${s.name} ${s.left ? `chỉ còn ${s.left}` : 'đã hết hàng'}`);
    if (short.length > 3) said.push(`${short.length - 3} món khác không đủ hàng`);
    const fix = short.every((s) => s.left) ? 'Giảm số lượng' : short.some((s) => s.left) ? 'Giảm số lượng hoặc bỏ món đã hết' : 'Bỏ món đã hết khỏi giỏ';
    throw new ApiError(
      HttpStatus.CONFLICT,
      'OUT_OF_STOCK',
      `${said.join(', ')}. ${fix} rồi đặt lại.`,
      short.map((s) => ({ path: ['items', s.n], message: s.left ? `Chỉ còn ${s.left}` : 'Hết hàng' })),
    );
  }
  return lines.map((l) => levels.get(keyOf(l.productId, l.variantId))?.id ?? null);
}

/** Trừ tồn của đơn vừa ghi; các dòng đã được `checkStock(…, true)` khóa. */
export async function takeStock(c: PoolClient, orderId: string): Promise<void> {
  await c.query(
    `UPDATE stock_levels s SET quantity = s.quantity - i.n, updated_at = now()
     FROM (SELECT stock_level_id, sum(quantity)::int AS n FROM order_items WHERE order_id = $1 GROUP BY stock_level_id) i
     WHERE s.id = i.stock_level_id`,
    [orderId],
  );
}

/** Cộng lại tồn khi hủy đơn, chỉ vào dòng đơn đã trừ. Dòng đã bị xóa (tắt theo dõi, bỏ biến thể) thì bỏ qua. */
export async function returnStock(c: PoolClient, orderId: string): Promise<void> {
  await c.query('SELECT 1 FROM stock_levels WHERE id IN (SELECT stock_level_id FROM order_items WHERE order_id = $1) ORDER BY id FOR UPDATE', [orderId]);
  await c.query(
    `UPDATE stock_levels s SET quantity = s.quantity + i.n, updated_at = now()
     FROM (SELECT stock_level_id, sum(quantity)::int AS n FROM order_items WHERE order_id = $1 GROUP BY stock_level_id) i
     WHERE s.id = i.stock_level_id`,
    [orderId],
  );
}
