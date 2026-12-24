/** Mã giảm giá (S195, BR-029). */
import { z } from 'zod';

export const VOUCHER_TYPES = ['percent', 'amount', 'freeship'] as const;
export const VoucherType = z.enum(VOUCHER_TYPES);
export type VoucherType = z.infer<typeof VoucherType>;

export const VOUCHER_STATUSES = ['running', 'upcoming', 'used_up', 'ended', 'stopped'] as const;
export const VoucherStatus = z.enum(VOUCHER_STATUSES);
export type VoucherStatus = z.infer<typeof VoucherStatus>;
/** Mục lọc ở Portal; `ended` gồm cả mã đã dừng và mã hết lượt. */
export const VOUCHER_FILTERS = ['running', 'upcoming', 'ended'] as const;
export type VoucherFilter = (typeof VOUCHER_FILTERS)[number];

/** Mẫu vé khách thấy (S451). Chỉ đổi hình, không đổi mức giảm. */
export const VOUCHER_STYLES = ['stub', 'header', 'solid', 'perforated', 'framed', 'striped'] as const;
export const VoucherStyle = z.enum(VOUCHER_STYLES);
export type VoucherStyle = z.infer<typeof VoucherStyle>;

export const MAX_VOUCHER_MONEY = 1_000_000_000;
export const MAX_VOUCHER_USES = 1_000_000;
export const MAX_VOUCHER_PER_CUSTOMER = 99;

/** Khách hay gõ thường và thừa dấu cách: so mã sau khi đã đưa về một dạng. */
export const tidyVoucherCode = (code: string) => code.replace(/\s/g, '').toUpperCase();
export const VOUCHER_CODE = /^[A-Z0-9]{4,20}$/;

/** Phần quyết định bớt bao nhiêu tiền. */
export interface VoucherTerms {
  type: VoucherType;
  /** Phần trăm hoặc số tiền; 0 với miễn phí giao. */
  value: number;
  /** Trần tiền giảm của mã theo phần trăm. */
  maxDiscount: number | null;
  minSubtotal: number;
}

/** Tiền bớt trên tiền hàng, làm tròn xuống đồng, không vượt tiền hàng. Mã miễn phí giao không bớt tiền hàng. */
export function voucherDiscount(v: VoucherTerms, subtotal: number): number {
  if (v.type === 'freeship') return 0;
  const off = v.type === 'amount' ? v.value : Math.floor((subtotal * v.value) / 100);
  return Math.min(off, v.maxDiscount ?? off, subtotal);
}

const Money = z.number().int().max(MAX_VOUCHER_MONEY, 'Số tiền tối đa 1.000.000.000đ');

export const VoucherInput = z
  .object({
    code: z.string().max(60).transform(tidyVoucherCode).pipe(z.string().regex(VOUCHER_CODE, 'Mã gồm 4–20 chữ cái không dấu và số')),
    /** Tên khách thấy trên vé; để trống thì vé hiện mã. */
    name: z.string().trim().max(60, 'Tên tối đa 60 ký tự').default(''),
    type: VoucherType,
    value: Money.min(0).default(0),
    maxDiscount: Money.min(1, 'Nhập số lớn hơn 0').nullable().default(null),
    minSubtotal: Money.min(0).default(0),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    /** null = không giới hạn. */
    totalLimit: z.number().int().min(1, 'Nhập số lớn hơn 0').max(MAX_VOUCHER_USES, 'Tổng số lượt tối đa 1.000.000').nullable().default(null),
    perCustomerLimit: z.number().int().min(1, 'Nhập số từ 1 tới 99').max(MAX_VOUCHER_PER_CUSTOMER, 'Nhập số từ 1 tới 99').default(1),
    /** Tắt thì khách phải tự gõ mã. */
    listed: z.boolean().default(true),
    style: VoucherStyle.default('stub'),
  })
  .strict()
  .refine((v) => v.type !== 'percent' || (v.value >= 1 && v.value <= 100), { path: ['value'], message: 'Nhập phần trăm từ 1 tới 100' })
  .refine((v) => v.type !== 'amount' || v.value >= 1, { path: ['value'], message: 'Nhập số tiền giảm lớn hơn 0' })
  .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), { path: ['endsAt'], message: 'Giờ kết thúc phải sau giờ bắt đầu' })
  // Ô không thuộc kiểu giảm đang chọn thì bỏ, để đổi kiểu không để lại số cũ.
  .transform((v) => ({ ...v, value: v.type === 'freeship' ? 0 : v.value, maxDiscount: v.type === 'percent' ? v.maxDiscount : null }));
export type VoucherInput = z.input<typeof VoucherInput>;

export const ManageVoucher = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  type: VoucherType,
  value: z.number().int(),
  maxDiscount: z.number().int().nullable(),
  minSubtotal: z.number().int(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  totalLimit: z.number().int().nullable(),
  perCustomerLimit: z.number().int(),
  listed: z.boolean(),
  style: VoucherStyle,
  status: VoucherStatus,
  /** Số lượt đang tính (đơn đã hủy không tính). */
  used: z.number().int(),
  /** Tổng tiền khách đã được bớt ở các lượt đang tính. */
  saved: z.number().int(),
  /** Từng có đơn dùng: chỉ còn sửa được tên, giờ kết thúc và tổng số lượt. */
  locked: z.boolean(),
});
export type ManageVoucher = z.infer<typeof ManageVoucher>;

/** Mã khách nhìn thấy, đang dùng được. */
export const PublicVoucher = z.object({
  code: z.string(),
  name: z.string(),
  type: VoucherType,
  value: z.number().int().min(0),
  maxDiscount: z.number().int().min(1).optional(),
  minSubtotal: z.number().int().min(0),
  endsAt: z.iso.datetime(),
  /** Vắng khi API cũ hơn Mini App: vẽ mẫu đầu. */
  style: VoucherStyle.optional(),
});
export type PublicVoucher = z.infer<typeof PublicVoucher>;

/** Mã đối chiếu với giỏ đang đặt. */
export const VoucherOffer = PublicVoucher.extend({
  usable: z.boolean(),
  /** Mỗi khách dùng được mấy lần; vắng khi API cũ hơn Mini App. */
  perCustomerLimit: z.number().int().min(1).optional(),
  /** Tổng phải trả bớt đi bao nhiêu khi dùng. */
  saving: z.number().int().min(0).optional(),
  /** Vì sao chưa dùng được. */
  reason: z.string().optional(),
});
export type VoucherOffer = z.infer<typeof VoucherOffer>;
