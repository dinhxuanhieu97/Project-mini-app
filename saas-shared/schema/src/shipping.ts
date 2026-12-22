/** Cách nhận hàng và phí giao của cửa hàng (S193). */
import { z } from 'zod';

export const FULFILLMENTS = ['delivery', 'pickup'] as const;
export const Fulfillment = z.enum(FULFILLMENTS);
export type Fulfillment = z.infer<typeof Fulfillment>;

/** Chữ hai cách nhận: Mini App và Portal dùng chung. */
export const FULFILLMENT_LABELS: Record<Fulfillment, string> = { delivery: 'Giao tận nơi', pickup: 'Nhận tại cửa hàng' };

export const MAX_SHIPPING_FEE = 10_000_000;
export const MAX_FREE_FROM = 1_000_000_000;

export const ShippingInput = z
  .object({
    delivery: z.boolean(),
    pickup: z.boolean(),
    /** null = cửa hàng báo phí riêng khi xác nhận đơn; 0 = miễn phí. */
    fee: z.number().int().min(0).max(MAX_SHIPPING_FEE, 'Phí giao tối đa 10.000.000đ').nullable().default(null),
    /** Tiền hàng từ mức này thì miễn phí giao; null = không có. */
    freeFrom: z.number().int().min(1).max(MAX_FREE_FROM, 'Mức miễn phí tối đa 1.000.000.000đ').nullable().default(null),
  })
  .strict()
  .refine((s) => s.delivery || s.pickup, { path: ['delivery'], message: 'Bật ít nhất một cách để khách nhận được hàng' })
  .refine((s) => s.freeFrom === null || !!s.fee, { path: ['fee'], message: 'Nhập phí giao trước, rồi mới đặt mức miễn phí' });
export type ShippingInput = z.input<typeof ShippingInput>;

export const ManageShipping = z.object({
  delivery: z.boolean(),
  pickup: z.boolean(),
  fee: z.number().int().nullable(),
  freeFrom: z.number().int().nullable(),
  /** Số chi nhánh khách đang thấy, để nhắc shop khi bật nhận tại cửa hàng mà chưa có địa chỉ nào. */
  visibleBranches: z.number().int(),
});
export type ManageShipping = z.infer<typeof ManageShipping>;
