import type { Link } from '@saas/schema';

export interface CategoryData {
  id: string;
  name: string;
  imageUrl?: string;
  /** Không có = danh mục gốc. */
  parentId?: string;
}

/** Một lựa chọn của sản phẩm (cỡ, màu, dung tích...) kèm giá riêng. */
export interface VariantData {
  id: string;
  name: string;
  price: number;
  /** 0 = hết hàng; undefined = không theo dõi tồn kho */
  stock?: number;
}

export interface ProductData {
  id: string;
  name: string;
  imageUrl?: string;
  price: number;
  originalPrice?: number;
  unit?: string;
  categoryId?: string;
  featured?: boolean;
  createdAt?: string;
  soldCount?: number;
  /** Có biến thể thì `price` là giá thấp nhất và khách phải chọn trước khi thêm vào giỏ. */
  variants?: VariantData[];
  /** 0 = hết hàng; undefined = không theo dõi tồn kho. Có biến thể thì số nằm ở từng biến thể. */
  stock?: number;
}

export interface ProductDetailData {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  unit?: string;
  categoryId?: string;
  description?: string;
  variants?: VariantData[];
  images: string[];
  /** 0 = hết hàng; undefined = không theo dõi tồn kho */
  stock?: number;
}

/** Còn từ 1 tới mức này: Portal ghi "Sắp hết", khách thấy "Chỉ còn N". */
export const LOW_STOCK = 5;

/** API gửi số còn của biến thể ở trường riêng; ghép vào từng biến thể để vẽ. */
export function withStock<T extends { variants?: VariantData[]; variantStock?: Record<string, number> }>({ variantStock, variants = [], ...p }: T): Omit<T, 'variants' | 'variantStock'> & { variants: VariantData[] } {
  return { ...p, variants: variants.map((v) => (variantStock?.[v.id] === undefined ? v : { ...v, stock: variantStock[v.id] })) };
}

/**
 * Số còn mua được; undefined = không giới hạn. Sản phẩm có biến thể mà chưa chọn thì chỉ biết là hết khi mọi biến thể đều hết.
 */
export function stockLeft(p: { stock?: number; variants?: VariantData[] }, variantId?: string | null): number | undefined {
  if (!p.variants?.length) return p.stock;
  if (variantId) return p.variants.find((v) => v.id === variantId)?.stock;
  return p.variants.every((v) => v.stock === 0) ? 0 : undefined;
}

/**
 * Dữ liệu nội dung mà các khối hiển thị (lấy từ CMS qua Public API ở Giai đoạn 5).
 * Thiếu trường nào thì khối tương ứng vẽ khung chờ.
 */
export interface BlockData {
  banners?: { id: string; title: string; subtitle?: string; imageUrl?: string; link?: Link }[];
  categories?: CategoryData[];
  promotions?: {
    id: string;
    title: string;
    label?: string;
    highlight: string;
    note?: string;
    ctaLabel: string;
    imageUrl?: string;
    link: Link;
  }[];
  services?: {
    id: string;
    name: string;
    imageUrl?: string;
    price: number;
    originalPrice?: number;
    sessions?: number;
    durationMin?: number;
    rating?: number;
    usedCount?: number;
  }[];
  products?: ProductData[];
  news?: { id: string; title: string; tag?: string; date: string; imageUrl?: string }[];
  branches?: { id: string; name: string; address: string; phone?: string; hours?: string; imageUrl?: string }[];
  profile?: { intro?: string; phone?: string; hours?: string; logoUrl?: string; zaloOaId?: string };
  /** Thẻ của khách đang xem; null = chưa đăng nhập. */
  membership?: { tierName: string; points: number; nextTierName?: string; nextTierPoints?: number } | null;
}

export const formatVnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return String(n);
}

/** Vị trí trong cây danh mục 2 cấp. Id không tồn tại coi như chưa chọn. */
export function categoryTree(categories: CategoryData[], selected: string | null) {
  const current = categories.find((c) => c.id === selected);
  const root = current?.parentId ? categories.find((c) => c.id === current.parentId) : current;
  return {
    current,
    root,
    roots: categories.filter((c) => !c.parentId),
    children: root ? categories.filter((c) => c.parentId === root.id) : [],
  };
}

/** Sản phẩm của một danh mục, gồm cả danh mục con của nó. */
export function productsIn(products: ProductData[], categories: CategoryData[], categoryId: string): ProductData[] {
  const ids = new Set([categoryId, ...categories.filter((c) => c.parentId === categoryId).map((c) => c.id)]);
  return products.filter((p) => p.categoryId && ids.has(p.categoryId));
}

/** Nguồn dữ liệu của khối sản phẩm: mới nhất, nổi bật, hoặc theo danh mục. */
export function pickProducts(data: BlockData | undefined, source: { kind: 'latest' | 'featured' | 'category'; categoryId?: string; limit: number }): ProductData[] {
  const all = data?.products ?? [];
  const list =
    source.kind === 'featured'
      ? all.filter((p) => p.featured)
      : source.kind === 'category'
        ? productsIn(all, data?.categories ?? [], source.categoryId ?? '')
        : all.slice().sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  return list.slice(0, source.limit);
}
