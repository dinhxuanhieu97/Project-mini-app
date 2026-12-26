/** Đơn hàng: khách đặt từ Mini App, trả khi nhận hoặc chuyển khoản. Giá luôn do máy chủ tính. */
import { z } from 'zod';
import { GatewayPayment, PaymentMethod, PaymentStatus, TransferInfo } from './payment';
import { Fulfillment } from './shipping';
import { VoucherOffer } from './voucher';

export const MAX_ORDER_LINES = 50;
export const MAX_QUANTITY = 99;

export const ORDER_STATUSES = ['new', 'confirmed', 'shipping', 'done', 'cancelled'] as const;
export const OrderStatus = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof OrderStatus>;

/** Bước chuyển hợp lệ. `done` và `cancelled` là trạng thái cuối. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'done', 'cancelled'],
  shipping: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};
/** Đơn khách tới lấy không có bước giao hàng. */
export const nextStatuses = (o: { status: OrderStatus; fulfillment: Fulfillment }): readonly OrderStatus[] =>
  ORDER_TRANSITIONS[o.status].filter((s) => o.fulfillment !== 'pickup' || s !== 'shipping');

/** Chữ trạng thái khách nhìn thấy; Portal dùng cùng chữ để hai bên nói giống nhau. */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao',
  done: 'Hoàn thành',
  cancelled: 'Đã hủy',
};

/** Số di động Việt Nam; cho phép gõ khoảng trắng, dấu chấm, gạch ngang; lưu dạng 0xxxxxxxxx. */
export const Phone = z
  .string()
  .max(20)
  .transform((s) => s.replace(/[\s.-]/g, '').replace(/^\+?84/, '0'))
  .pipe(z.string().regex(/^0\d{9}$/, 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0'));

export const OrderCustomer = z
  .object({
    name: z.string().trim().min(1, 'Nhập họ tên người nhận').max(80),
    phone: Phone,
    address: z.string().trim().min(5, 'Nhập địa chỉ nhận hàng').max(300),
  })
  .strict();

/** Tới lấy tại cửa hàng thì không cần địa chỉ. */
export const PickupCustomer = OrderCustomer.omit({ address: true });

const OrderItems = z
  .array(z.object({ productId: z.uuid(), variantId: z.uuid().optional(), quantity: z.number().int().min(1).max(MAX_QUANTITY) }).strict())
  .min(1)
  .max(MAX_ORDER_LINES)
  .refine((items) => new Set(items.map((i) => `${i.productId}:${i.variantId ?? ''}`)).size === items.length, 'Mỗi sản phẩm (cùng biến thể) chỉ một dòng');

/** Khách gõ gì cũng nhận: sai dạng thì trả cùng câu với mã không có, không phải lỗi 400. */
const VoucherCodeTyped = z.string().max(60);

export const OrderInput = z
  .object({
    /** Mã do thiết bị tạo: gửi lại cùng mã thì không sinh đơn thứ hai, và dùng để xem lại đơn. */
    clientRef: z.uuid(),
    items: OrderItems,
    customer: OrderCustomer.partial({ address: true }),
    note: z.string().trim().max(500).optional(),
    paymentMethod: PaymentMethod.default('cod'),
    /** Mini App bản cũ không gửi: coi là giao tận nơi (S193). */
    fulfillment: Fulfillment.optional(),
    /** Chi nhánh khách tới lấy, khi `fulfillment` là `pickup`. */
    branchId: z.uuid().optional(),
    /** Mã giảm giá khách đang dùng; máy chủ đưa về chữ hoa rồi mới so. */
    voucherCode: VoucherCodeTyped.optional(),
    /** Tổng tiền khách đang thấy. Khác giá hiện tại thì từ chối để khách xem lại. */
    expectedTotal: z.number().int().min(0),
  })
  .strict()
  .refine((o) => o.fulfillment === 'pickup' || o.customer.address !== undefined, { path: ['customer', 'address'], message: 'Nhập địa chỉ nhận hàng' });
export type OrderInput = z.input<typeof OrderInput>;

export const OrderLine = z.object({
  productId: z.uuid(),
  name: z.string(),
  /** Tên biến thể khách đã chọn, chép lại lúc đặt. */
  variant: z.string().optional(),
  unit: z.string().optional(),
  price: z.number().int().min(0),
  quantity: z.number().int().min(1),
});
export type OrderLine = z.infer<typeof OrderLine>;

/** Các khoản tiền của một đơn: `total = subtotal - discount + (shippingFee ?? 0)`. */
const money = {
  /** Tiền hàng. */
  subtotal: z.number().int().min(0),
  discount: z.number().int().min(0),
  /** Không có = chưa tính, cửa hàng báo riêng; 0 = miễn phí. */
  shippingFee: z.number().int().min(0).optional(),
  /** Số tiền khách phải trả. */
  total: z.number().int().min(0),
  /** Mã giảm giá đã dùng. Mã miễn phí giao thì `discount` là 0 và `shippingFee` là 0. */
  voucherCode: z.string().optional(),
};
export interface OrderMoney {
  subtotal: number;
  discount: number;
  shippingFee?: number;
  total: number;
  fulfillment: Fulfillment;
  voucherCode?: string;
}

/** Xem trước tiền của giỏ. Cách nhận để trống hoặc shop không mở thì máy chủ chọn cách đang mở. */
export const QuoteInput = z.object({ items: OrderItems, fulfillment: Fulfillment.optional(), voucherCode: VoucherCodeTyped.optional() }).strict();
export type QuoteInput = z.input<typeof QuoteInput>;

export const OrderQuote = z.object({
  /** Các cách nhận cửa hàng đang mở; luôn có ít nhất một. */
  methods: z.array(Fulfillment).min(1),
  /** Cách nhận đã dùng để tính số tiền này. */
  fulfillment: Fulfillment,
  lines: z.array(OrderLine),
  ...money,
  /** Câu báo cho khách, máy chủ đã viết sẵn. */
  notices: z.array(z.string()),
  /** Vì sao mã khách gửi lên chưa dùng được; số tiền ở trên khi đó chưa trừ mã. */
  voucherError: z.string().optional(),
  /** Các mã công khai của cửa hàng, mã bớt nhiều nhất đứng đầu. Rỗng khi chỉ có mã ẩn; vắng khi không có mã nào đang chạy. */
  vouchers: z.array(VoucherOffer).optional(),
});
export type OrderQuote = z.infer<typeof OrderQuote>;

/**
 * Các dòng tiền hiện trên dòng Tổng cộng, chung cho Mini App và Portal. `amount` null = phí giao chưa tính.
 * `code` là mã giảm giá tạo ra dòng đó.
 * Không có khoản cộng trừ nào thì không lặp lại "Tiền hàng", vì nó bằng đúng Tổng cộng.
 */
export function moneyLines(o: OrderMoney): { key: 'subtotal' | 'discount' | 'shipping'; label: string; amount: number | null; code?: string }[] {
  const delivery = o.fulfillment === 'delivery';
  const code = o.voucherCode ? { code: o.voucherCode } : {};
  return [
    ...(o.discount > 0 || (delivery && o.shippingFee !== undefined) ? [{ key: 'subtotal' as const, label: 'Tiền hàng', amount: o.subtotal }] : []),
    ...(o.discount > 0 ? [{ key: 'discount' as const, label: 'Giảm giá', amount: -o.discount, ...code }] : []),
    // Không bớt tiền hàng mà vẫn có mã: đó là mã miễn phí giao.
    ...(delivery ? [{ key: 'shipping' as const, label: 'Phí giao', amount: o.shippingFee ?? null, ...(o.discount > 0 ? {} : code) }] : []),
  ];
}

export const PickupBranch = z.object({ name: z.string(), address: z.string() });
export type PickupBranch = z.infer<typeof PickupBranch>;

/** Public API trả cho thiết bị đã đặt. Không chứa thông tin cá nhân. */
export const OrderReceipt = z.object({
  code: z.string(),
  status: OrderStatus,
  ...money,
  fulfillment: Fulfillment,
  /** Nơi khách tới lấy, chép lại lúc đặt. Trống khi cửa hàng chưa có chi nhánh. */
  pickupBranch: PickupBranch.optional(),
  createdAt: z.iso.datetime(),
  items: z.array(OrderLine),
  paymentMethod: PaymentMethod,
  paymentStatus: PaymentStatus,
  paidAmount: z.number().int().min(0),
  /** Đơn chọn trả qua cổng nhưng khách đang mở trong Zalo, nơi chưa dùng được cổng. Có `transfer` thì chuyển khoản thay. */
  gatewayBlocked: z.boolean().optional(),
  /** Chỉ có khi đơn còn thiếu tiền, chưa hủy, và chọn chuyển khoản hoặc `gatewayBlocked`. */
  transfer: TransferInfo.optional(),
  /** Chỉ có khi đơn chọn trả qua cổng, còn thiếu tiền và mã vẫn còn hạn. */
  gatewayPayment: GatewayPayment.optional(),
  /** Đơn đặt trong Zalo mà khách chưa bấm xác nhận trên màn của Zalo. Khách chỉ thấy khi đang mở trong Zalo. */
  zaloUnconfirmed: z.boolean().optional(),
});
export type OrderReceipt = z.infer<typeof OrderReceipt>;

/** Tham số `createOrder` của Zalo Checkout SDK, máy chủ đã ký. Đưa nguyên vào SDK: đổi một trường là sai chữ ký. */
export const ZaloCheckoutTicket = z.object({
  amount: z.number().int().min(1),
  desc: z.string(),
  item: z.array(z.object({ id: z.string(), amount: z.number().int() })),
  extradata: z.string(),
  method: z.string(),
  mac: z.string(),
});
export type ZaloCheckoutTicket = z.infer<typeof ZaloCheckoutTicket>;

export const ManageOrder = OrderReceipt.extend({
  id: z.uuid(),
  customer: z.object({ name: z.string(), phone: z.string(), address: z.string().optional() }),
  note: z.string().optional(),
  /** Người của shop đã bấm "Đã nhận tiền"; hoàn tác được. */
  received: z.object({ id: z.uuid(), amount: z.number().int().min(1), by: z.string(), at: z.iso.datetime() }).optional(),
});
export type ManageOrder = z.infer<typeof ManageOrder>;
