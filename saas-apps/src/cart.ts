/** Giỏ hàng trên thiết bị. Mã thuần, có test. */
import { stockLeft, type ProductData } from '@saas/blocks';
import { MAX_ORDER_LINES, MAX_QUANTITY } from '@saas/schema';

export interface CartLine {
  productId: string;
  /** Biến thể đã chọn; trống nếu sản phẩm không có biến thể. */
  variantId?: string;
  /** Tên biến thể lúc chọn, để hiện được cả khi biến thể đã bị xóa. */
  variant?: string;
  quantity: number;
  /** Giữ tên để vẫn gọi được món khi sản phẩm đã ngừng bán. */
  name: string;
}

export interface Cart {
  /**
   * Mã của lần đặt này. Đổi mỗi khi giỏ đổi: gửi lại cùng giỏ (mất mạng) không tạo đơn trùng,
   * còn giỏ khác thì là đơn khác.
   */
  ref: string;
  lines: CartLine[];
}

export type NewRef = () => string;
const newRef: NewRef = () => crypto.randomUUID();

export const emptyCart = (ref: NewRef = newRef): Cart => ({ ref: ref(), lines: [] });
const withLines = (lines: CartLine[], ref: NewRef): Cart => ({ ref: ref(), lines });

/** Khóa một dòng giỏ: sản phẩm, hoặc sản phẩm kèm biến thể (cùng sản phẩm khác biến thể là hai dòng). */
export const lineKey = (l: { productId: string; variantId?: string }) => (l.variantId ? `${l.productId}:${l.variantId}` : l.productId);

/** `left` là số cửa hàng còn (trống: không giới hạn); trong giỏ đã đủ số đó thì không thêm nữa. */
export function addToCart(
  cart: Cart,
  product: { id: string; name: string; variant?: { id: string; name: string }; left?: number },
  ref: NewRef = newRef,
): { cart: Cart; added: boolean; short?: boolean } {
  const key = lineKey({ productId: product.id, variantId: product.variant?.id });
  const found = cart.lines.find((l) => lineKey(l) === key);
  if (product.left !== undefined && (found?.quantity ?? 0) >= product.left) return { cart, added: false, short: true };
  if (found ? found.quantity >= MAX_QUANTITY : cart.lines.length >= MAX_ORDER_LINES) return { cart, added: false };
  const lines = found
    ? cart.lines.map((l) => (l === found ? { ...l, quantity: l.quantity + 1 } : l))
    : [
        ...cart.lines,
        { productId: product.id, ...(product.variant ? { variantId: product.variant.id, variant: product.variant.name } : {}), name: product.name, quantity: 1 },
      ];
  return { cart: withLines(lines, ref), added: true };
}

/** 0 hoặc ít hơn thì bỏ món. `key` là `lineKey` của dòng. */
export function setQuantity(cart: Cart, key: string, quantity: number, ref: NewRef = newRef): Cart {
  const q = Math.min(Math.floor(quantity), MAX_QUANTITY);
  return withLines(
    cart.lines.flatMap((l) => (lineKey(l) !== key ? [l] : q > 0 ? [{ ...l, quantity: q }] : [])),
    ref,
  );
}

export const cartCount = (cart: Cart) => cart.lines.reduce((n, l) => n + l.quantity, 0);

/**
 * Ghép giỏ với giá đang bán. Món không còn trong danh sách, hoặc biến thể đã bị xóa/đã thêm sau khi chọn,
 * thì `price` trống và không tính tiền (khách phải bỏ món rồi chọn lại). Món hết hàng cũng không tính tiền;
 * món còn ít hơn số trong giỏ (`short`) thì phải giảm trước khi đặt.
 */
export function priceCart(cart: Cart, products: ProductData[]) {
  const rows = cart.lines.map((line) => {
    const product = products.find((p) => p.id === line.productId);
    const variants = product?.variants ?? [];
    const variant = line.variantId ? variants.find((v) => v.id === line.variantId) : undefined;
    const valid = !!product && (variants.length > 0 ? !!variant : !line.variantId);
    const left = valid ? stockLeft(product!, variant?.id) : undefined;
    return { line, product: valid ? product : undefined, variant, price: valid ? (variant?.price ?? product!.price) : undefined, left, short: left !== undefined && line.quantity > left };
  });
  return {
    rows,
    total: rows.reduce((sum, r) => sum + (r.price !== undefined && r.left !== 0 ? r.price * r.line.quantity : 0), 0),
    orderable: rows.length > 0 && rows.every((r) => r.product && !r.short),
  };
}

const isLine = (l: any): l is CartLine =>
  typeof l?.productId === 'string' &&
  typeof l.name === 'string' &&
  (l.variantId === undefined || (typeof l.variantId === 'string' && typeof l.variant === 'string')) && Number.isInteger(l.quantity) && l.quantity >= 1 && l.quantity <= MAX_QUANTITY;

/**
 * Giỏ lúc mở app. Bản xem thử (QR) dùng giỏ trong bộ nhớ, không đọc giỏ đã lưu của bản công khai
 * và không ghi vào đó (S209): nếu không, món thêm khi xem thử sẽ hiện ở bản thật trên cùng máy.
 */
export function startCart(raw: string | null, preview: boolean, ref: NewRef = newRef): Cart {
  return preview ? emptyCart(ref) : parseCart(raw, ref);
}

/** Ghi giỏ xuống máy. Bản xem thử không ghi, để giỏ xem thử không lẫn vào bản công khai (S209). */
export function saveCart(s: { set(key: string, value: unknown): void }, key: string, cart: Cart, preview: boolean): void {
  if (!preview) s.set(key, cart);
}

/** Dữ liệu lưu hỏng hoặc kiểu cũ thì coi như giỏ trống. */
export function parseCart(raw: string | null, ref: NewRef = newRef): Cart {
  try {
    const v = JSON.parse(raw ?? '');
    if (typeof v?.ref === 'string' && Array.isArray(v.lines)) return { ref: v.ref, lines: v.lines.filter(isLine).slice(0, MAX_ORDER_LINES) };
  } catch {
    /* bỏ qua */
  }
  return emptyCart(ref);
}

const MAX_SAVED_ORDERS = 20;
export function parseRefs(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? '');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_ORDERS) : [];
  } catch {
    return [];
  }
}
export const rememberOrder = (refs: string[], ref: string) => [ref, ...refs.filter((r) => r !== ref)].slice(0, MAX_SAVED_ORDERS);

/** Bộ nhớ có thể bị chặn (chế độ riêng tư): khi đó giỏ chỉ sống trong phiên. */
export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* bỏ qua */
    }
  },
};
