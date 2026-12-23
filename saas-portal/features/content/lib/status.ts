import type { ProductStatus } from '@saas/schema';

export type StatusView = 'all' | ProductStatus;

interface Shown {
  visible: boolean;
}
interface Category extends Shown {
  id: string;
  parentId: string | null;
}

export const statusOf = (item: Shown): Exclude<ProductStatus, 'trash'> => (item.visible ? 'published' : 'draft');

export const inView = (view: StatusView) => (item: Shown) => view === 'all' || statusOf(item) === view;

export function countStatus(items: Shown[], trash: number): Record<StatusView, number> {
  const published = items.filter((i) => i.visible).length;
  return { all: items.length, published, draft: items.length - published, trash };
}

/** Danh mục chứa sản phẩm, hoặc danh mục cha của nó, đang ẩn: bật bán khách vẫn chưa thấy (BR-032). */
export function hiddenByCategory(parentId: string | null, categories: Category[]): boolean {
  const own = categories.find((c) => c.id === parentId);
  if (!own) return false;
  return !own.visible || categories.find((c) => c.id === own.parentId)?.visible === false;
}
