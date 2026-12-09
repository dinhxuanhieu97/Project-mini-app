/** Gửi và xem lại đơn qua Public API. */
import { OrderCustomer, OrderReceipt, type OrderInput } from '@saas/schema';

export interface CustomerForm {
  name: string;
  phone: string;
  address: string;
  note: string;
}
export type CustomerErrors = Partial<Record<'name' | 'phone' | 'address', string>>;
export const EMPTY_CUSTOMER: CustomerForm = { name: '', phone: '', address: '', note: '' };

export function checkCustomer({ note: _note, ...customer }: CustomerForm): CustomerErrors {
  const r = OrderCustomer.safeParse(customer);
  if (r.success) return {};
  const out: CustomerErrors = {};
  for (const i of r.error.issues) out[i.path[0] as keyof CustomerErrors] ??= i.message;
  return out;
}

export type SubmitResult =
  | { ok: true; receipt: OrderReceipt }
  /** `stale`: giá hoặc hàng đã đổi, cần tải lại nội dung. */
  | { ok: false; message: string; stale: boolean };

const base = (apiUrl: string) => `${apiUrl.replace(/\/$/, '')}/v1/public/orders`;
const OFFLINE = 'Chưa gửi được đơn. Kiểm tra mạng rồi bấm Đặt hàng lại, đơn sẽ không bị tạo trùng.';

export async function submitOrder(apiUrl: string, merchantId: string, input: OrderInput, fetchFn: typeof fetch = fetch): Promise<SubmitResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}?merchantId=${encodeURIComponent(merchantId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const parsed = OrderReceipt.safeParse(body);
      return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, message: OFFLINE, stale: false };
    }
    if (res.status === 404) return { ok: false, message: 'Cửa hàng đang tạm ngưng nhận đơn.', stale: false };
    // 400, 409, 429: máy chủ đã viết thông báo cho khách.
    if (res.status < 500 && typeof body.message === 'string') return { ok: false, message: body.message, stale: res.status === 409 };
    return { ok: false, message: OFFLINE, stale: false };
  } catch {
    return { ok: false, message: OFFLINE, stale: false };
  }
}

/** Cửa hàng có nhận chuyển khoản không. Không hỏi được thì chỉ còn trả khi nhận. */
export async function loadBankTransfer(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchFn(`${apiUrl.replace(/\/$/, '')}/v1/public/payment-options?merchantId=${encodeURIComponent(merchantId)}`, {
      headers: { accept: 'application/json' },
    });
    return res.ok && ((await res.json()) as { bankTransfer?: unknown }).bankTransfer === true;
  } catch {
    return false;
  }
}

export type ReceiptResult = { ok: true; receipt: OrderReceipt } | { ok: false; reason: 'gone' | 'error' };

export async function loadReceipt(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<ReceiptResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}/${encodeURIComponent(ref)}?merchantId=${encodeURIComponent(merchantId)}`, {
      headers: { accept: 'application/json' },
    });
    if (res.status === 404) return { ok: false, reason: 'gone' };
    if (!res.ok) return { ok: false, reason: 'error' };
    const parsed = OrderReceipt.safeParse(await res.json());
    return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, reason: 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
