/** Dựng dữ liệu cho khung xem trước từ API quản lý, giống cách Public API trả cho khách. */
import { withStock, type BlockData } from '@saas/blocks';
import { PublicContent, type ContentKind, type ManageProfile, type ManageVoucher, type StockLevel } from '@saas/schema';

export interface ManageItem {
  id: string;
  title: string;
  data: Record<string, unknown>;
  imageUrl: string | null;
  parentId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  sortOrder: number;
  visible: boolean;
  stock?: StockLevel[] | null;
}

/** Tồn kho theo hình dạng Public API. */
function publicStock(stock: StockLevel[] | null | undefined) {
  if (!stock) return {};
  const single = stock.find((l) => l.variantId === null);
  return single ? { stock: single.quantity } : { variantStock: Object.fromEntries(stock.map((l) => [l.variantId, l.quantity])) };
}

const LIMIT = 50;

export function toBlockData(lists: Record<ContentKind, ManageItem[]>, { logoId: _logo, ...profile }: ManageProfile = {}, vouchers: ManageVoucher[] = []): BlockData | undefined {
  // API quản lý đã xếp theo sortOrder rồi thời điểm tạo; sort của JS giữ nguyên thứ tự khi bằng nhau.
  const shown = (kind: ContentKind) => lists[kind].filter((i) => i.visible).slice(0, LIMIT);
  const base = (i: ManageItem) => ({ id: i.id, title: i.title, ...(i.imageUrl ? { imageUrl: i.imageUrl } : {}) });
  // Đảo trước khi sắp (sort giữ ổn định): tin cùng ngày thì mục tạo sau đứng trước.
  const posts = lists.post
    .filter((i) => i.visible)
    .reverse()
    .sort((a, b) => a.sortOrder - b.sortOrder || String(b.data.publishedAt).localeCompare(String(a.data.publishedAt)))
    .slice(0, LIMIT);
  // Cùng quy tắc hiển thị với Public API: danh mục (hoặc cha của nó) bị ẩn thì ẩn cả mục bên trong.
  const byId = new Map(lists.category.map((c) => [c.id, c]));
  const open = (parentId?: string | null): boolean => {
    const p = parentId ? byId.get(parentId) : undefined;
    return !p || (p.visible && open(p.parentId));
  };
  const categories = lists.category.filter((i) => i.visible && open(i.parentId));
  const products = lists.product.filter((i) => i.visible && open(i.parentId));
  const parsed = PublicContent.safeParse({
    profile,
    // Mã ẩn và mã không còn chạy thì khách không thấy.
    vouchers: vouchers.filter((v) => v.listed && v.status === 'running').map(({ maxDiscount, ...v }) => ({ ...v, ...(maxDiscount ? { maxDiscount } : {}) })),
    branches: shown('branch').map((i) => {
      const { title, ...x } = base(i);
      return { ...x, name: title, ...i.data };
    }),
    categories: categories.map((i) => {
      const { title, ...x } = base(i);
      return { ...x, name: title, ...(i.parentId ? { parentId: i.parentId } : {}) };
    }),
    products: products.map((i) => {
      const { title, ...x } = base(i);
      const { description: _d, gallery: _g, ...data } = i.data;
      return { ...x, name: title, featured: false, ...data, ...publicStock(i.stock), createdAt: i.createdAt, ...(i.parentId ? { categoryId: i.parentId } : {}) };
    }),
    banners: shown('banner').map((i) => ({ ...base(i), ...i.data })),
    services: shown('service').map((i) => {
      const { title, ...x } = base(i);
      return { ...x, name: title, ...i.data };
    }),
    promotions: shown('promotion').map((i) => ({ ...base(i), ...i.data })),
    news: posts.map((i) => {
      const { body: _body, ...data } = i.data;
      return { ...base(i), ...data };
    }),
  });
  if (!parsed.success) return undefined;
  const { news, products: items, ...rest } = parsed.data;
  return { ...rest, products: items.map(withStock), news: news.map(({ publishedAt, ...n }) => ({ ...n, date: publishedAt.split('-').reverse().join('/') })) };
}
