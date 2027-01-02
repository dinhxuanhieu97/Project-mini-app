import { ApiFail, api } from '../../../lib/client';
import { browserT } from '../../../lib/i18n/browser';
import type { TopupInfo } from '../../wallet/lib/wallet';

export type AddonOrderStatus = 'pending' | 'done' | 'cancelled' | 'replaced' | 'expired' | 'price_changed' | 'addon_gone' | 'failed';

/** Đơn mua tiện ích đang chờ tiền, hoặc kết quả của đơn gần nhất (API `manage/addons/order`). */
export interface AddonOrder {
  id: string;
  addonKey: string;
  name: string;
  status: AddonOrderStatus;
  priceCredit: number;
  months: number;
  balanceCredit: number;
  remainingVnd: number;
  /** Đã nhận được kể từ lúc bấm mua. */
  receivedVnd: number;
  expiresAt: string;
  grantedUntil: string | null;
  /** Chỉ có khi còn thiếu tiền và người xem đã xác minh email. */
  payment: TopupInfo | null;
}

export interface AddonOrderOpened {
  grantedUntil: string | null;
  order: AddonOrder | null;
}

export type PaymentMethod = 'wallet' | 'bank';

export const uncertain = (e: unknown) => e instanceof ApiFail && (e.code === 'NETWORK' || e.code === 'BAD_RESPONSE' || e.status >= 500);

/** Mã yêu cầu chưa rõ kết quả. Lưu theo tab để khách tải lại trang rồi mua tiếp vẫn không bị trừ hai lần. */
const REQUEST_KEY = 'mua-dang-do:';
export const requestIds = new Map<string, string>();
const savedId = (item: string) => {
  try {
    return requestIds.get(item) ?? sessionStorage.getItem(REQUEST_KEY + item);
  } catch {
    return null;
  }
};
function saveId(item: string, id: string | null) {
  if (id) requestIds.set(item, id);
  else requestIds.delete(item);
  try {
    if (id) sessionStorage.setItem(REQUEST_KEY + item, id);
    else sessionStorage.removeItem(REQUEST_KEY + item);
  } catch {
    // Trình duyệt chặn lưu: vẫn còn mã trong bộ nhớ tới khi tải lại trang.
  }
}

/** Giữ mã theo cửa hàng và món cho tới khi biết chắc kết quả. */
export async function openOrder(merchantId: string, key: string, priceCredit: number, paymentMethod: PaymentMethod) {
  const item = `${merchantId}:${key}`;
  const requestId = savedId(item) ?? crypto.randomUUID();
  saveId(item, requestId);
  try {
    const result = await api<AddonOrderOpened>(`/api/proxy/manage/addons/${key}/orders`, {
      method: 'POST', json: { priceCredit, requestId, paymentMethod }, merchantId,
    });
    if (!result?.order?.id && !result?.grantedUntil) throw new ApiFail(201, 'BAD_RESPONSE', browserT('errors')('unreadableWrite'));
    if (savedId(item) === requestId) saveId(item, null);
    return result;
  } catch (e) {
    // S602: lỗi phiên, giới hạn lượt gọi… có thể xảy ra trước khi API tra mã cũ.
    if (e instanceof ApiFail && e.status === 409 &&
        ['PRICE_CHANGED', 'PAYMENT_CHANGED', 'REQUEST_REUSED', 'PLAN_TOO_FAR', 'TOPUP_UNAVAILABLE'].includes(e.code) &&
        savedId(item) === requestId) {
      saveId(item, null);
    }
    throw e;
  }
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
