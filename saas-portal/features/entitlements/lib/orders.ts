import type { TopupInfo } from '../../wallet/lib/wallet';

export type AddonOrderStatus = 'pending' | 'done' | 'expired' | 'price_changed' | 'addon_gone' | 'failed';

/** Đơn mua tiện ích đang chờ tiền, hoặc kết quả của đơn gần nhất (API `manage/addons/order`). */
export interface AddonOrder {
  id: string;
  addonKey: string;
  name: string;
  status: AddonOrderStatus;
  priceCredit: number;
  remainingVnd: number;
  /** Đã nhận được kể từ lúc bấm mua. */
  receivedVnd: number;
  expiresAt: string;
  grantedUntil: string | null;
  /** null khi không còn chờ tiền, hoặc người xem chưa xác minh email. */
  payment: TopupInfo | null;
}

export interface AddonOrderOpened {
  grantedUntil: string | null;
  order: AddonOrder | null;
}

/** Tiền ở hộp mua: dùng Credit có sẵn trước, còn lại mới phải chuyển. Tính bằng Credit. */
export function billFor(price: number, balance: number): { used: number; due: number; left: number } {
  const used = Math.min(price, balance);
  return { used, due: price - used, left: balance - used };
}

const SEEN_KEY = 'saas.addon-order-seen';

/** Kết quả của đơn nào người dùng đã đóng thì không báo lại ở máy này. */
export const seenOrder = (): string | null => {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
};
export const markOrderSeen = (id: string) => {
  try {
    localStorage.setItem(SEEN_KEY, id);
  } catch {
    // Trình duyệt chặn lưu: lần sau báo lại, không sao.
  }
};
