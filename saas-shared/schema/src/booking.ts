/** Đặt lịch dịch vụ: khách chọn giờ trong Mini App, shop xác nhận. Giờ tính theo Việt Nam (UTC+7, không đổi giờ mùa). */
import { z } from 'zod';
import { Phone } from './order';

export const MAX_BOOKING_STAFF = 30;

export const BOOKING_STATUSES = ['new', 'confirmed', 'done', 'no_show', 'cancelled'] as const;
export const BookingStatus = z.enum(BOOKING_STATUSES);
export type BookingStatus = z.infer<typeof BookingStatus>;

export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['done', 'no_show', 'cancelled'],
  done: [],
  no_show: [],
  cancelled: [],
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  new: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  done: 'Hoàn thành',
  no_show: 'Khách không đến',
  cancelled: 'Đã hủy',
};

const VN_OFFSET_MS = 7 * 3600_000;

/** Ngày theo lịch Việt Nam, dạng YYYY-MM-DD. */
export const vnDate = (at: Date) => new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
/** Thời điểm ứng với ngày và giờ Việt Nam. */
export const vnInstant = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

export const ClockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ có dạng HH:MM');
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const BookingStaffInput = z
  .object({
    /** Không có = nhân viên mới. */
    id: z.uuid().optional(),
    name: z.string().trim().min(1, 'Nhập tên nhân viên').max(60),
    active: z.boolean(),
  })
  .strict();

export const BookingSettingsInput = z
  .object({
    enabled: z.boolean(),
    /** 0 = Chủ nhật … 6 = Thứ bảy. */
    openDays: z.array(z.number().int().min(0).max(6)).min(1, 'Chọn ít nhất một ngày mở cửa').max(7).refine((d) => new Set(d).size === d.length, 'Ngày bị lặp'),
    openTime: ClockTime,
    closeTime: ClockTime,
    stepMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
    /** Khách phải đặt trước ít nhất ngần này phút. */
    leadMinutes: z.number().int().min(0).max(10080),
    maxDaysAhead: z.number().int().min(1).max(60),
    /** Số khách cùng lúc khi shop không khai nhân viên. */
    capacity: z.number().int().min(1).max(50),
    /** Gửi thư nhắc shop trước giờ hẹn; 0 = không nhắc. */
    reminderMinutes: z.number().int().min(0).max(2880),
    staff: z.array(BookingStaffInput).max(MAX_BOOKING_STAFF),
  })
  .strict()
  .refine((s) => minutesOf(s.closeTime) > minutesOf(s.openTime), { message: 'Giờ đóng cửa phải sau giờ mở cửa', path: ['closeTime'] });
export type BookingSettingsInput = z.infer<typeof BookingSettingsInput>;
export type BookingSettings = Omit<BookingSettingsInput, 'staff'> & { staff: { id: string; name: string; active: boolean }[] };

export const BookingCustomer = z.object({ name: z.string().trim().min(1, 'Nhập họ tên').max(80), phone: Phone }).strict();

export const BookingInput = z
  .object({
    /** Mã do thiết bị tạo: gửi lại cùng mã thì không sinh lịch thứ hai, và dùng để xem lại. */
    clientRef: z.uuid(),
    serviceId: z.uuid(),
    date: z.iso.date(),
    time: ClockTime,
    /** Bỏ trống = ai rảnh cũng được. */
    staffId: z.uuid().optional(),
    customer: BookingCustomer,
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type BookingInput = z.input<typeof BookingInput>;

/** Shop tự thêm lịch (khách gọi điện, khách đến trực tiếp). Số điện thoại có thể bỏ trống. */
export const ShopBookingInput = BookingInput.extend({
  customer: z.object({ name: BookingCustomer.shape.name, phone: Phone.optional() }).strict(),
});
export type ShopBookingInput = z.input<typeof ShopBookingInput>;

export const BookingOptions = z.object({
  enabled: z.boolean(),
  /** Những ngày còn trong khoảng nhận đặt và shop mở cửa. */
  dates: z.array(z.iso.date()),
  staff: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type BookingOptions = z.infer<typeof BookingOptions>;

export const BookingSlots = z.object({ slots: z.array(ClockTime) });
export type BookingSlots = z.infer<typeof BookingSlots>;

/** Shop đổi giờ một lịch còn mở. */
export const RescheduleInput = z
  .object({
    date: z.iso.date(),
    time: ClockTime,
    /** Bỏ trống = giữ người cũ nếu rảnh, không thì ai rảnh cũng được. */
    staffId: z.uuid().optional(),
    /** Giờ shop đang thấy; lịch đã bị người khác đổi thì từ chối. */
    previousStartsAt: z.iso.datetime(),
    /** Nhân viên shop đang thấy, `null` nếu lịch chưa có ai: chỉ đổi người thì giờ không đổi nên phải so riêng. */
    previousStaffId: z.uuid().nullable(),
  })
  .strict();
export type RescheduleInput = z.input<typeof RescheduleInput>;

/** Public API trả cho thiết bị đã đặt. Không chứa thông tin cá nhân. */
export const BookingReceipt = z.object({
  code: z.string(),
  status: BookingStatus,
  serviceName: z.string(),
  price: z.number().int().min(0),
  durationMin: z.number().int().min(5),
  startsAt: z.iso.datetime(),
  staffName: z.string().optional(),
  /** Cửa hàng đã đổi giờ so với lúc đặt. */
  rescheduled: z.literal(true).optional(),
  createdAt: z.iso.datetime(),
});
export type BookingReceipt = z.infer<typeof BookingReceipt>;

export const BookingSource = z.enum(['online', 'shop']);

export const ManageBooking = BookingReceipt.extend({
  id: z.uuid(),
  /** `online`: khách đặt trong Mini App; `shop`: cửa hàng tự thêm. */
  source: BookingSource,
  staffId: z.uuid().optional(),
  customer: z.object({ name: z.string(), phone: z.string().optional() }),
  note: z.string().optional(),
});
export type ManageBooking = z.infer<typeof ManageBooking>;

/** Một trang danh sách lịch của cửa hàng. */
export interface BookingPage {
  items: ManageBooking[];
  /** Lịch còn chờ mà đã hết giờ, chưa được đóng. */
  overdueCount: number;
  /** Gửi lại làm `after` để lấy trang sau; không có là hết. */
  nextAfter?: string;
}

/** Cho Portal báo lịch mới khi đang mở. */
export interface BookingSummary {
  newCount: number;
  latest?: { id: string; code: string; serviceName: string; startsAt: string; status: BookingStatus };
}
