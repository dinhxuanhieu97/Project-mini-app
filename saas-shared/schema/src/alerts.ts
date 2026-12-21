/**
 * Báo cho chủ shop khi có đơn mới hoặc đơn đã nhận đủ tiền, gửi qua máy chủ SMTP của chính shop.
 * Luồng chép từ PNTicket (thông báo email cho nhà xe).
 */
import { z } from 'zod';

/** Tên máy chủ công khai: không nhận IP hay tên nội bộ (chặn dò mạng nội bộ của máy chủ API). */
const HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const INTERNAL_SUFFIX = /\.(local|localhost|internal|lan|home|corp|intranet)$/;

const Email = z.string().trim().toLowerCase().max(254).pipe(z.email('Email không hợp lệ'));

export const MAX_RECIPIENTS = 5;

export const AlertSettingsInput = z
  .object({
    enabled: z.boolean(),
    smtpHost: z
      .string()
      .trim()
      .toLowerCase()
      .refine((h) => HOST.test(h) && !INTERNAL_SUFFIX.test(h), 'Tên máy chủ gửi mail không hợp lệ, ví dụ smtp.gmail.com'),
    smtpPort: z.union([z.literal(465), z.literal(587)]),
    smtpUser: Email,
    /** Bỏ trống = giữ mật khẩu đã lưu. */
    smtpPassword: z.string().max(200).optional(),
    fromName: z
      .string()
      .trim()
      .max(80)
      .refine((v) => !/[\r\n\0]/.test(v), 'Tên người gửi không được xuống dòng')
      .optional(),
    recipients: z
      .array(Email)
      .min(1, 'Nhập ít nhất một email nhận')
      .max(MAX_RECIPIENTS, `Tối đa ${MAX_RECIPIENTS} email nhận`)
      .refine((l) => new Set(l).size === l.length, 'Email nhận bị trùng'),
    onNewOrder: z.boolean(),
    onPaid: z.boolean(),
    /** Lịch hẹn mới, và thư nhắc trước giờ hẹn. */
    onBooking: z.boolean().default(true),
    onFeedback: z.boolean().optional(),
    /** Mật khẩu đăng nhập Portal: thư chứa thông tin đơn nên đổi nơi nhận phải xác nhận. */
    password: z.string().min(1, 'Nhập mật khẩu đăng nhập').max(128),
  })
  .strict();
export type AlertSettingsInput = z.input<typeof AlertSettingsInput>;

/** Không bao giờ trả mật khẩu SMTP. */
export const AlertSettings = z.object({
  enabled: z.boolean(),
  smtpHost: z.string(),
  smtpPort: z.union([z.literal(465), z.literal(587)]),
  smtpUser: z.string(),
  fromName: z.string().optional(),
  recipients: z.array(z.string()),
  onNewOrder: z.boolean(),
  onPaid: z.boolean(),
  onBooking: z.boolean(),
  onFeedback: z.boolean(),
  lastSentAt: z.iso.datetime().optional(),
  lastError: z.string().optional(),
});
export type AlertSettings = z.infer<typeof AlertSettings>;

/** Portal hỏi định kỳ để báo đơn mới ngay trên màn hình. */
export const OrderSummary = z.object({
  newCount: z.number().int().min(0),
  latest: z.object({ id: z.uuid(), code: z.string(), total: z.number().int().min(0), status: z.string() }).optional(),
});
export type OrderSummary = z.infer<typeof OrderSummary>;
