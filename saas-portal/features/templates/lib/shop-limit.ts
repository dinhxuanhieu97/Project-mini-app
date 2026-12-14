export interface ShopQuota {
  owned: number;
  /** null = gói không giới hạn số cửa hàng. */
  limit: number | null;
}

/** Thông báo khi tài khoản đã dùng hết suất cửa hàng của gói; null nếu còn chỗ hoặc chưa biết. */
export function shopLimitMessage(q: ShopQuota | undefined): string | null {
  if (!q || q.limit === null || q.owned < q.limit) return null;
  return `Gói của bạn cho tối đa ${q.limit} cửa hàng và bạn đã có ${q.owned}. Vào cửa hàng hiện có để quản lý. Muốn tạo thêm, hãy xóa bớt một cửa hàng trước.`;
}
