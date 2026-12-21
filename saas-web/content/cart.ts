/** Giỏ thử trên trang chủ: chỉ đổi số trong bộ nhớ trang. */
export const MAX_PER_DISH = 9;

export type CartCounts = Record<string, number>;

export function changeCount(counts: CartCounts, id: string, step: number): CartCounts {
  return { ...counts, [id]: Math.min(MAX_PER_DISH, Math.max(0, (counts[id] ?? 0) + step)) };
}

export function cartSummary(counts: CartCounts, dishes: readonly { id: string; price: number }[]) {
  return {
    items: dishes.reduce((sum, dish) => sum + (counts[dish.id] ?? 0), 0),
    total: dishes.reduce((sum, dish) => sum + (counts[dish.id] ?? 0) * dish.price, 0),
  };
}
