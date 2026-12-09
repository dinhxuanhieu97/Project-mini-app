/** Đặt lịch qua Public API. */
import { BookingCustomer, BookingOptions, BookingReceipt, BookingSlots, type BookingInput } from '@saas/schema';

export interface BookingForm {
  name: string;
  phone: string;
  note: string;
}
export type BookingErrors = Partial<Record<'name' | 'phone', string>>;

export function checkBooking({ name, phone }: BookingForm): BookingErrors {
  const r = BookingCustomer.safeParse({ name, phone });
  if (r.success) return {};
  const out: BookingErrors = {};
  for (const i of r.error.issues) out[i.path[0] as keyof BookingErrors] ??= i.message;
  return out;
}

/** Ngày YYYY-MM-DD thành nhãn nút chọn, ví dụ { weekday: 'T3', day: '02/03' }. */
export function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return { weekday: d === 0 ? 'CN' : `T${d + 1}`, day: `${date.slice(8, 10)}/${date.slice(5, 7)}` };
}

export const bookingTime = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(iso));

const url = (apiUrl: string, path: string, query: Record<string, string>) => `${apiUrl.replace(/\/$/, '')}/v1/public/${path}?${new URLSearchParams(query)}`;
const accept = { headers: { accept: 'application/json' } };

export async function loadBookingOptions(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch): Promise<BookingOptions | undefined> {
  try {
    const res = await fetchFn(url(apiUrl, 'booking-options', { merchantId }), accept);
    return res.ok ? BookingOptions.parse(await res.json()) : undefined;
  } catch {
    return undefined;
  }
}

/** undefined = không hỏi được (mạng, dịch vụ ngừng nhận). */
export async function loadSlots(apiUrl: string, query: { merchantId: string; serviceId: string; date: string; staffId?: string }, fetchFn: typeof fetch = fetch): Promise<string[] | undefined> {
  const { staffId, ...rest } = query;
  try {
    const res = await fetchFn(url(apiUrl, 'booking-slots', { ...rest, ...(staffId ? { staffId } : {}) }), accept);
    return res.ok ? BookingSlots.parse(await res.json()).slots : undefined;
  } catch {
    return undefined;
  }
}

export type BookResult =
  | { ok: true; receipt: BookingReceipt }
  /** `stale`: giờ hoặc cài đặt đã đổi, cần hỏi lại giờ trống. */
  | { ok: false; message: string; stale: boolean };

const OFFLINE = 'Chưa gửi được lịch hẹn. Kiểm tra mạng rồi bấm Đặt lịch lại, lịch sẽ không bị tạo trùng.';

export async function submitBooking(apiUrl: string, merchantId: string, input: BookingInput, fetchFn: typeof fetch = fetch): Promise<BookResult> {
  try {
    const res = await fetchFn(url(apiUrl, 'bookings', { merchantId }), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const parsed = BookingReceipt.safeParse(body);
      return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, message: OFFLINE, stale: false };
    }
    if (res.status === 404) return { ok: false, message: 'Cửa hàng đang tạm ngưng nhận lịch.', stale: false };
    if (res.status < 500 && typeof body.message === 'string') return { ok: false, message: body.message, stale: res.status === 409 };
    return { ok: false, message: OFFLINE, stale: false };
  } catch {
    return { ok: false, message: OFFLINE, stale: false };
  }
}

/** null = máy chủ không còn lịch này; undefined = chưa tải được. */
export async function loadBooking(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<BookingReceipt | null | undefined> {
  try {
    const res = await fetchFn(url(apiUrl, `bookings/${encodeURIComponent(ref)}`, { merchantId }), accept);
    if (res.status === 404) return null;
    return res.ok ? BookingReceipt.parse(await res.json()) : undefined;
  } catch {
    return undefined;
  }
}
