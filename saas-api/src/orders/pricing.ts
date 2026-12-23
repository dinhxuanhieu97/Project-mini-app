/**
 * Cách tính tiền duy nhất của đơn hàng (S193). Đặt đơn và xem trước cùng gọi `priceOrder`,
 * nên số khách thấy luôn bằng số cửa hàng thu.
 */
import { HttpStatus } from '@nestjs/common';
import { type Fulfillment, type OrderInput, type OrderLine, type OrderQuote } from '@saas/schema';
import type { PoolClient } from 'pg';
import { ApiError } from '../common/errors';
import { SHOWN } from '../content/content.service';
import { readShipping, type ShippingRule } from '../shipping/rule';
import { checkStock } from '../stock/stock';

export type { ShippingRule };

export interface PricedLine {
  productId: string;
  variantId: string | null;
  variant: string | null;
  name: string;
  unit: string | null;
  price: number;
  quantity: number;
  /** Dòng tồn kho của món; null = không theo dõi số lượng. */
  stockLevelId: string | null;
}

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/**
 * Thứ tự cố định: giá món (Flash Sale S196 đổi ở `priceLines`) → tiền hàng → mã giảm giá (S195) → phí giao → tổng.
 * Mức miễn phí giao so với tiền hàng sau khi giảm. `shippingFee` null = chưa tính, cửa hàng báo riêng.
 */
export function sumOrder(lines: { price: number; quantity: number }[], fulfillment: Fulfillment, shipping: ShippingRule | null) {
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const discount = 0; // S195: mã giảm giá tính ở đây, không vượt subtotal.
  const goods = subtotal - discount;
  const fee = shipping?.fee ?? null;
  const freeFrom = shipping?.freeFrom ?? null;
  const shippingFee = fulfillment === 'pickup' ? 0 : fee !== null && freeFrom !== null && goods >= freeFrom ? 0 : fee;
  const notices = shippingFee && freeFrom !== null ? [`Mua thêm ${vnd(freeFrom - goods)} để được miễn phí giao`] : [];
  return { subtotal, discount, shippingFee, total: goods + (shippingFee ?? 0), notices };
}

/** Giá từng món theo dữ liệu đang bán. Mỗi dòng phải khớp sản phẩm đang hiện và đúng biến thể. */
async function priceLines(c: PoolClient, items: OrderInput['items'], hold: boolean): Promise<PricedLine[]> {
  const found = await c.query(
    `SELECT i.id, i.title, i.data FROM content_items i WHERE i.id = ANY($1::uuid[]) AND i.kind = 'product' AND ${SHOWN}`,
    [items.map((i) => i.productId)],
  );
  const products = new Map<string, any>(found.rows.map((r) => [r.id, r]));
  const lines: Omit<PricedLine, 'stockLevelId'>[] = [];
  const missing: { path: (string | number)[]; message: string }[] = [];
  for (const [n, it] of items.entries()) {
    const p = products.get(it.productId);
    // Sản phẩm có biến thể thì bắt buộc chọn, không có thì không được kèm.
    const variants = (p?.data.variants as { id: string; name: string; price: number }[] | undefined) ?? [];
    const v = it.variantId ? variants.find((x) => x.id === it.variantId) : undefined;
    if (!p || (variants.length > 0 ? !v : it.variantId !== undefined)) {
      missing.push({ path: ['items', n], message: it.productId });
      continue;
    }
    lines.push({
      productId: it.productId,
      variantId: v?.id ?? null,
      variant: v?.name ?? null,
      name: p.title as string,
      unit: (p.data.unit as string) ?? null,
      price: v ? v.price : (p.data.price as number),
      quantity: it.quantity,
    });
  }
  if (missing.length) {
    throw new ApiError(HttpStatus.CONFLICT, 'ITEM_UNAVAILABLE', 'Có sản phẩm không còn bán hoặc đã đổi lựa chọn. Xem lại giỏ hàng rồi đặt lại.', missing);
  }
  const levels = await checkStock(c, lines, hold);
  return lines.map((l, n) => ({ ...l, stockLevelId: levels[n]! }));
}

/**
 * Tính tiền một giỏ và kiểm còn đủ hàng. `hold` (chỉ khi đặt đơn) giữ khóa tồn kho tới hết transaction.
 * Cách nhận khách muốn mà cửa hàng không mở thì tính theo cách đang mở; nơi gọi so lại `fulfillment`.
 */
export async function priceOrder(c: PoolClient, input: { items: OrderInput['items']; fulfillment?: Fulfillment }, { hold = false } = {}) {
  const lines = await priceLines(c, input.items, hold);
  const shipping = await readShipping(c);
  const methods: Fulfillment[] = shipping ? [...(shipping.delivery ? (['delivery'] as const) : []), ...(shipping.pickup ? (['pickup'] as const) : [])] : ['delivery'];
  const fulfillment = input.fulfillment && methods.includes(input.fulfillment) ? input.fulfillment : methods[0]!;
  return { methods, fulfillment, lines, ...sumOrder(lines, fulfillment, shipping) };
}
export type PricedOrder = Awaited<ReturnType<typeof priceOrder>>;

/** Bản trả cho khách của kết quả tính tiền. */
export function quoteView(p: PricedOrder, asked?: Fulfillment): OrderQuote {
  const { shippingFee, lines, notices, ...rest } = p;
  const switched = asked && asked !== p.fulfillment;
  return {
    ...rest,
    ...(shippingFee !== null ? { shippingFee } : {}),
    lines: lines.map(({ productId, name, variant, unit, price, quantity }): OrderLine => ({ productId, name, ...(variant ? { variant } : {}), ...(unit ? { unit } : {}), price, quantity })),
    notices: [...(switched ? [asked === 'pickup' ? 'Cửa hàng không còn nhận khách tới lấy. Đơn này sẽ giao tận nơi.' : 'Cửa hàng không còn giao tận nơi. Bạn tới cửa hàng lấy đơn này.'] : []), ...notices],
  };
}
