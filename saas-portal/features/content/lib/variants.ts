import { MAX_VARIANTS } from '@saas/schema';

/** Một dòng biến thể trên form: giá còn là chữ chủ shop đang gõ. */
export interface VariantRow {
  id: string;
  name: string;
  price: string;
}

export { MAX_VARIANTS };

export const newVariantId = () => crypto.randomUUID();

export function toVariantRows(data: Record<string, unknown> | undefined): VariantRow[] {
  const list = Array.isArray(data?.variants) ? (data!.variants as { id: string; name: string; price: number }[]) : [];
  return list.map((v) => ({ id: v.id, name: v.name, price: String(v.price) }));
}

/** Giá gõ dấu chấm/phẩy ngăn cách vẫn nhận; chữ lạ gửi nguyên để máy chủ báo lỗi. Dòng để trống hoàn toàn thì bỏ. */
export function toVariantData(rows: VariantRow[]): { id: string; name: string; price: number | string }[] {
  return rows
    .filter((r) => r.name.trim() !== '' || r.price.trim() !== '')
    .map((r) => {
      const raw = r.price.trim();
      return { id: r.id, name: r.name.trim(), price: /^\d[\d.,\s]*$/.test(raw) ? Number(raw.replace(/\D/g, '')) : raw };
    });
}

/** Giá thấp nhất để báo "Từ ..."; undefined nếu chưa có dòng nào hợp lệ. */
export function lowestPrice(rows: VariantRow[]): number | undefined {
  const prices = toVariantData(rows)
    .map((v) => v.price)
    .filter((p): p is number => typeof p === 'number');
  return prices.length ? Math.min(...prices) : undefined;
}
