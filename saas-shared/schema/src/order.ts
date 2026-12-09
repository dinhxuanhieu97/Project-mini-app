/** Đơn hàng: khách đặt từ Mini App, trả khi nhận hoặc chuyển khoản. Giá luôn do máy chủ tính. */
import { z } from 'zod';
import { PaymentMethod, PaymentStatus, TransferInfo } from './payment';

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

export const OrderInput = z
  .object({
    /** Mã do thiết bị tạo: gửi lại cùng mã thì không sinh đơn thứ hai, và dùng để xem lại đơn. */
    clientRef: z.uuid(),
    items: z
      .array(z.object({ productId: z.uuid(), variantId: z.uuid().optional(), quantity: z.number().int().min(1).max(MAX_QUANTITY) }).strict())
      .min(1)
      .max(MAX_ORDER_LINES)
      .refine((items) => new Set(items.map((i) => `${i.productId}:${i.variantId ?? ''}`)).size === items.length, 'Mỗi sản phẩm (cùng biến thể) chỉ một dòng'),
    customer: OrderCustomer,
    note: z.string().trim().max(500).optional(),
    paymentMethod: PaymentMethod.default('cod'),
    /** Tổng tiền khách đang thấy. Khác giá hiện tại thì từ chối để khách xem lại. */
    expectedTotal: z.number().int().min(0),
  })
  .strict();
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

/** Public API trả cho thiết bị đã đặt. Không chứa thông tin cá nhân. */
export const OrderReceipt = z.object({
  code: z.string(),
  status: OrderStatus,
  total: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  items: z.array(OrderLine),
  paymentMethod: PaymentMethod,
  paymentStatus: PaymentStatus,
  paidAmount: z.number().int().min(0),
  /** Chỉ có khi đơn chọn chuyển khoản, còn thiếu tiền và chưa hủy. */
  transfer: TransferInfo.optional(),
});
export type OrderReceipt = z.infer<typeof OrderReceipt>;

export const ManageOrder = OrderReceipt.extend({
  id: z.uuid(),
  customer: z.object({ name: z.string(), phone: z.string(), address: z.string() }),
  note: z.string().optional(),
});
export type ManageOrder = z.infer<typeof ManageOrder>;
