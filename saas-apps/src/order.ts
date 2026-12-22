/** Gửi và xem lại đơn qua Public API. */
import { OrderCustomer, OrderQuote, OrderReceipt, PickupCustomer, type Fulfillment, type OrderInput, type QuoteInput } from '@saas/schema';

export interface CustomerForm {
  name: string;
  phone: string;
  address: string;
  note: string;
}
export type CustomerErrors = Partial<Record<'name' | 'phone' | 'address', string>>;
export const EMPTY_CUSTOMER: CustomerForm = { name: '', phone: '', address: '', note: '' };

/** Cách nhận khách đã chọn; giữ ở App để mở trang khác rồi quay lại không phải chọn lại. */
export interface PickupChoice {
  fulfillment?: Fulfillment;
  branchId?: string;
}

/** Tới lấy thì không cần địa chỉ. */
export function checkCustomer({ note: _note, address, ...customer }: CustomerForm, fulfillment: Fulfillment = 'delivery'): CustomerErrors {
  const r = fulfillment === 'pickup' ? PickupCustomer.safeParse(customer) : OrderCustomer.safeParse({ ...customer, address });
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

type Failure = { ok: false; message: string; stale: boolean };

/** Gửi lên và đọc câu trả lời. `offline` là câu hiện khi mất mạng, máy chủ lỗi hoặc trả lời lạ. */
async function post<T>(url: string, input: unknown, read: (body: unknown) => T | undefined, offline: string, fetchFn: typeof fetch): Promise<{ ok: true; value: T } | Failure> {
  const failed: Failure = { ok: false, message: offline, stale: false };
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const value = read(body);
      return value === undefined ? failed : { ok: true, value };
    }
    if (res.status === 404) return { ok: false, message: 'Cửa hàng đang tạm ngưng nhận đơn.', stale: false };
    // 400, 409, 429: máy chủ đã viết thông báo cho khách.
    if (res.status < 500 && typeof body.message === 'string') return { ok: false, message: body.message, stale: res.status === 409 };
    return failed;
  } catch {
    return failed;
  }
}

export async function submitOrder(apiUrl: string, merchantId: string, input: OrderInput, fetchFn: typeof fetch = fetch): Promise<SubmitResult> {
  const r = await post(`${base(apiUrl)}?merchantId=${encodeURIComponent(merchantId)}`, input, (b) => OrderReceipt.safeParse(b).data, OFFLINE, fetchFn);
  return r.ok ? { ok: true, receipt: r.value } : r;
}

export type QuoteResult = { ok: true; quote: OrderQuote } | Failure;

/** Hỏi máy chủ số tiền phải trả: Mini App không tự tính phí giao. */
export async function loadQuote(apiUrl: string, merchantId: string, input: QuoteInput, fetchFn: typeof fetch = fetch): Promise<QuoteResult> {
  const r = await post(
    `${base(apiUrl)}/quote?merchantId=${encodeURIComponent(merchantId)}`,
    input,
    (b) => OrderQuote.safeParse(b).data,
    'Chưa tính được tiền. Kiểm tra mạng rồi bấm Thử lại.',
    fetchFn,
  );
  return r.ok ? { ok: true, quote: r.value } : r;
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
