import type { StockInput, StockLevel } from '@saas/schema';

/** Tồn kho trên form sản phẩm. Khóa của `levels` là mã biến thể, hoặc '' cho sản phẩm không có biến thể. */
export interface StockForm {
  track: boolean;
  /** Sản phẩm đang được theo dõi trên máy chủ. */
  saved: boolean;
  /** `seen` là số trên máy chủ lúc mở form, gửi kèm để không ghi đè phần đơn mới vừa trừ. */
  levels: Record<string, { text: string; seen: number | null }>;
}

export const levelKey = (variantId: string | null) => variantId ?? '';
/** Ô số lượng chỉ nhận chữ số; tối đa 1.000.000. */
export const digits = (text: string) => text.replace(/\D/g, '').slice(0, 7);

export function toStockForm(stock: StockLevel[] | null | undefined): StockForm {
  return { track: !!stock, saved: !!stock, levels: Object.fromEntries((stock ?? []).map((l) => [levelKey(l.variantId), { text: String(l.quantity), seen: l.quantity }])) };
}

/** Phần `stock` gửi lên; undefined khi không theo dõi từ trước tới nay (API bản cũ không biết trường này). */
export function toStockInput(form: StockForm, variantIds: string[]): StockInput | undefined {
  if (!form.track) return form.saved ? { track: false } : undefined;
  return {
    track: true,
    levels: (variantIds.length ? variantIds : [null]).map((variantId) => {
      const level = form.levels[levelKey(variantId)];
      return { variantId, quantity: Number(level?.text || NaN), seen: level?.seen ?? null };
    }),
  };
}

/** Số trên máy chủ vừa đổi khi đang mở form: ô chưa sửa lấy số mới, ô đang gõ giữ nguyên. */
export function refreshStock(form: StockForm, stock: StockLevel[] | null | undefined): StockForm {
  const fresh = new Map((stock ?? []).map((l) => [levelKey(l.variantId), l.quantity]));
  const levels: StockForm['levels'] = {};
  for (const key of new Set([...Object.keys(form.levels), ...fresh.keys()])) {
    const old = form.levels[key];
    const seen = fresh.get(key) ?? null;
    const untouched = !old || old.text === String(old.seen ?? '');
    levels[key] = { text: untouched && seen !== null ? String(seen) : old!.text, seen };
  }
  return { ...form, saved: !!stock, levels };
}

export type StockTone = 'out' | 'low' | undefined;
export const stockTone = (quantity: number, low: number): StockTone => (quantity === 0 ? 'out' : quantity <= low ? 'low' : undefined);
