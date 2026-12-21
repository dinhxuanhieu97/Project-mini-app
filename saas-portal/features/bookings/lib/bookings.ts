/** Chữ và nút thao tác của trang Lịch hẹn. Mã thuần, có test. */
import { BOOKING_TRANSITIONS, RescheduleInput, ShopBookingInput, timeOf, vnDate, type BookingSettings, type BookingStatus, type ManageBooking } from '@saas/schema';

const ACTION_LABELS: Record<Exclude<BookingStatus, 'new'>, string> = {
  confirmed: 'Xác nhận lịch',
  done: 'Hoàn thành',
  no_show: 'Khách không đến',
  cancelled: 'Hủy lịch',
};

const started = (b: Pick<ManageBooking, 'startsAt'>, now: number) => Date.parse(b.startsAt) <= now;

/** "Hoàn thành" và "Khách không đến" chỉ hiện khi đã tới giờ hẹn (máy chủ cũng chặn). */
export function bookingActions(b: Pick<ManageBooking, 'status' | 'startsAt'>, now = Date.now()) {
  return BOOKING_TRANSITIONS[b.status]
    .filter((next) => (next !== 'done' && next !== 'no_show') || started(b, now))
    .map((next) => ({ next, label: ACTION_LABELS[next as Exclude<BookingStatus, 'new'>], confirm: next === 'cancelled' || next === 'no_show' }));
}

const SOON_MS = 2 * 3600_000;

/** Nhãn nhắc trên lịch còn mở: sắp đến giờ (trong 2 giờ) thì gọi nhắc khách, đã qua giờ thì cần đóng lịch. */
export function timing(b: Pick<ManageBooking, 'status' | 'startsAt'>, now = Date.now()): 'soon' | 'past' | null {
  if (b.status !== 'new' && b.status !== 'confirmed') return null;
  if (started(b, now)) return 'past';
  return Date.parse(b.startsAt) - now <= SOON_MS ? 'soon' : null;
}

export const bookingTime = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', weekday: 'long', day: '2-digit', month: '2-digit' }).format(new Date(iso));

/** Giờ trong ngày theo Việt Nam, ví dụ "09:30". */
export const clockTime = (iso: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Đầu nhóm theo ngày: "Hôm nay" + thứ, ngày; ngày xa hơn thì thứ + ngày, khác năm thì thêm năm. */
export function dayGroup(iso: string, now = Date.now()): { key: string; label: string; sub: string } {
  const key = vnDate(new Date(iso));
  const today = vnDate(new Date(now));
  const days = Math.round((Date.parse(key) - Date.parse(today)) / 86_400_000);
  const format = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', ...o }).format(new Date(iso));
  const weekday = format({ weekday: 'long' });
  // vi-VN viết ngày và tháng không kèm năm bằng dấu gạch; đổi về "22/12" như cách người bán hàng viết.
  const [y, m, d] = key.split('-');
  const date = y === today.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y}`;
  const near = ({ [-1]: 'Hôm qua', 0: 'Hôm nay', 1: 'Ngày mai' } as Record<number, string>)[days];
  return near ? { key, label: near, sub: `${weekday}, ${date}` } : { key, label: weekday, sub: date };
}

export const confirmQuestion = (b: Pick<ManageBooking, 'code'>, next: BookingStatus) =>
  next === 'no_show' ? `Ghi nhận khách của lịch ${b.code} không đến? Không sửa lại được.` : `Hủy lịch ${b.code}? Không khôi phục được. Nhớ báo cho khách.`;

export type BookingFilter = 'open' | 'overdue' | 'done' | 'no_show' | 'cancelled';
export const BOOKING_FILTERS: { value: BookingFilter; label: string }[] = [
  { value: 'open', label: 'Đang chờ' },
  { value: 'overdue', label: 'Quá giờ' },
  { value: 'done', label: 'Hoàn thành' },
  { value: 'no_show', label: 'Khách không đến' },
  { value: 'cancelled', label: 'Đã hủy' },
];

export const emptyBookings = (f: BookingFilter) =>
  f === 'open' ? 'Chưa có lịch hẹn sắp tới. Lịch khách đặt trong Mini App hoặc bạn tự thêm sẽ hiện ở đây.' : f === 'overdue' ? 'Không có lịch nào quá giờ.' : `Không có lịch nào ở mục "${BOOKING_FILTERS.find((x) => x.value === f)!.label}".`;

/** Thứ Hai đứng đầu; giá trị theo Date.getDay (0 = Chủ nhật). */
export const WEEKDAYS = [
  [1, 'T2'],
  [2, 'T3'],
  [3, 'T4'],
  [4, 'T5'],
  [5, 'T6'],
  [6, 'T7'],
  [0, 'CN'],
] as const;

export interface ShopBookingFields {
  serviceId: string;
  date: string;
  time: string;
  staffId: string;
  name: string;
  phone: string;
  note: string;
}

export interface ShopBookingRef {
  key: string;
  clientRef: string;
}

/** Gửi lại đúng nội dung cũ (mất mạng giữa chừng) thì giữ mã để không sinh lịch đôi; sửa nội dung thì cấp mã mới. */
export function refFor(previous: ShopBookingRef | undefined, fields: ShopBookingFields, make: () => string): ShopBookingRef {
  const key = JSON.stringify(fields);
  return previous?.key === key ? previous : { key, clientRef: make() };
}

function shopBookingBody(f: ShopBookingFields, clientRef: string): ShopBookingInput {
  return {
    clientRef,
    serviceId: f.serviceId,
    date: f.date,
    time: f.time.slice(0, 5),
    ...(f.staffId ? { staffId: f.staffId } : {}),
    customer: { name: f.name, ...(f.phone.trim() ? { phone: f.phone.trim() } : {}) },
    ...(f.note.trim() ? { note: f.note.trim() } : {}),
  };
}

export function checkShopBooking(f: ShopBookingFields, clientRef: string): { body: ShopBookingInput } | { error: string } {
  const body = shopBookingBody(f, clientRef);
  const r = ShopBookingInput.safeParse(body);
  return r.success ? { body } : { error: r.error.issues[0]!.message };
}

export function shopBookingErrors(f: ShopBookingFields, range?: { min: string; max: string }): Partial<Record<keyof ShopBookingFields, string>> {
  const errors: Partial<Record<keyof ShopBookingFields, string>> = {};
  const result = ShopBookingInput.safeParse(shopBookingBody(f, '00000000-0000-4000-8000-000000000000'));
  const hints: Record<keyof ShopBookingFields, string> = {
    serviceId: 'Chọn dịch vụ khách muốn đặt.', date: 'Chọn ngày hẹn hợp lệ.', time: 'Chọn giờ hẹn theo định dạng giờ và phút.',
    staffId: 'Chọn một nhân viên trong danh sách hoặc “Ai rảnh cũng được”.', name: 'Nhập tên khách từ 1 đến 80 ký tự.',
    phone: 'Nhập 10 chữ số, bắt đầu bằng 0, hoặc để trống.', note: 'Rút gọn ghi chú còn tối đa 500 ký tự.',
  };
  if (!result.success) for (const issue of result.error.issues) {
    const key = (issue.path[0] === 'customer' ? issue.path[1] : issue.path[0]) as keyof ShopBookingFields;
    if (key in hints) errors[key] = hints[key];
  }
  if (!errors.date && range && (f.date < range.min || f.date > range.max)) {
    const display = (value: string) => value.split('-').reverse().join('/');
    errors.date = `Chọn ngày từ ${display(range.min)} đến ${display(range.max)}.`;
  }
  return errors;
}

/** Khoảng ngày máy chủ nhận khi shop tự thêm lịch (xem BookingsService.add). */
export const shopDateRange = (now: Date) => ({ min: vnDate(new Date(now.getTime() - 86_400_000)), max: vnDate(new Date(now.getTime() + 365 * 86_400_000)) });

/** Ngày và giờ Việt Nam của một thời điểm, để điền sẵn form đổi giờ. */
export function vnParts(iso: string) {
  const at = new Date(iso);
  return { date: vnDate(at), time: timeOf((at.getUTCHours() * 60 + at.getUTCMinutes() + 7 * 60) % 1440) };
}

export const canReschedule = (b: Pick<ManageBooking, 'status'>) => b.status === 'new' || b.status === 'confirmed';

export function checkReschedule(f: { date: string; time: string; staffId: string }, previous: Pick<ManageBooking, 'startsAt' | 'staffId'>): { body: RescheduleInput } | { error: string } {
  const body: RescheduleInput = { date: f.date, time: f.time.slice(0, 5), ...(f.staffId ? { staffId: f.staffId } : {}), previousStartsAt: previous.startsAt, previousStaffId: previous.staffId ?? null };
  const r = RescheduleInput.safeParse(body);
  return r.success ? { body } : { error: 'Chọn đủ ngày và giờ mới' };
}

/** Câu nhắc sau khi đổi: khách đặt trong Mini App tự thấy giờ mới khi mở lại, nhưng không được báo. */
export const rescheduledNotice = (b: Pick<ManageBooking, 'code' | 'startsAt' | 'source'>) =>
  `Đã đổi lịch ${b.code} sang ${bookingTime(b.startsAt)}. ${b.source === 'online' ? 'Khách thấy giờ mới khi mở Mini App nhưng không được thông báo, hãy báo cho khách.' : 'Nhớ báo cho khách.'}`;

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  enabled: true,
  openDays: [0, 1, 2, 3, 4, 5, 6],
  openTime: '09:00',
  closeTime: '19:00',
  stepMinutes: 30,
  leadMinutes: 60,
  maxDaysAhead: 14,
  capacity: 1,
  reminderMinutes: 120,
  staff: [],
};
