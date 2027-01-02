/**
 * Hai cách nhận tiền trước: chuyển khoản và cổng thanh toán (ADR-007).
 * Chuyển khoản VietQR tự đối soát (SePay). Mỗi shop dùng tài khoản ngân hàng của chính mình:
 * tiền đi thẳng vào tài khoản shop, nền tảng không giữ tiền (ADR-001 D3).
 */
import { z } from 'zod';
import { findBank } from './banks';

export const PAYMENT_METHODS = ['cod', 'bank', 'zalopay', 'momo'] as const;
export const PaymentMethod = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof PaymentMethod>;

export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'] as const;
export const PaymentStatus = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof PaymentStatus>;
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Chờ chuyển khoản',
  partial: 'Chuyển thiếu',
  paid: 'Đã thanh toán',
};

/** Cổng thanh toán shop tự nối bằng tài khoản của mình. */
export const GATEWAY_PROVIDERS = ['zalopay', 'momo'] as const;
export const GatewayProvider = z.enum(GATEWAY_PROVIDERS);
export type GatewayProvider = z.infer<typeof GatewayProvider>;
export const GATEWAY_LABELS: Record<GatewayProvider, string> = { zalopay: 'ZaloPay', momo: 'MoMo' };
export const isGateway = (method: PaymentMethod): method is GatewayProvider => (GATEWAY_PROVIDERS as readonly string[]).includes(method);

/** Nhãn trạng thái tiền cho khách, theo cách trả đã chọn. */
export function paymentStatusLabel(method: PaymentMethod, status: PaymentStatus): string {
  if (!isGateway(method) || status === 'paid') return PAYMENT_STATUS_LABELS[status];
  return status === 'unpaid' ? `Chờ trả qua ${GATEWAY_LABELS[method]}` : 'Trả thiếu';
}

/** Nhận cả mã viết tắt, lưu về một mã duy nhất trong `BANKS`. */
export const BankCode = z
  .string()
  .refine((v) => !!findBank(v), 'Chọn ngân hàng trong danh sách')
  .transform((v) => findBank(v)!.code);
export const AccountNumber = z.string().trim().regex(/^[0-9A-Za-z]{4,30}$/, 'Số tài khoản gồm 4–30 chữ số hoặc chữ cái, không dấu cách');

/** Đổi nơi nhận tiền phải nhập lại mật khẩu. */
export const PaymentAccountInput = z
  .object({
    bankCode: BankCode,
    accountNumber: AccountNumber,
    /** Số tài khoản ảo SePay cấp cho tài khoản này; khách chuyển vào số này. Trống = nhận ở số tài khoản chính. */
    vaNumber: z.union([z.literal(''), AccountNumber]).optional(),
    accountName: z.string().trim().min(1, 'Nhập tên chủ tài khoản').max(120).refine((v) => !v.includes('@'), 'Nhập tên trên tài khoản ngân hàng, không phải email'),
    password: z.string().min(1, 'Nhập mật khẩu đăng nhập').max(128),
  })
  .strict();
export type PaymentAccountInput = z.input<typeof PaymentAccountInput>;

export const PaymentAccount = z.object({
  bankCode: z.string(),
  accountNumber: z.string(),
  vaNumber: z.string().optional(),
  accountName: z.string(),
  updatedAt: z.iso.datetime(),
});
export type PaymentAccount = z.infer<typeof PaymentAccount>;

/**
 * Tình trạng nối SePay của tài khoản đang cài.
 * BAD_KEY: sai khóa webhook. BAD_DATA: tin không đọc được. OTHER_ACCOUNT: SePay đang báo tiền của tài khoản khác.
 */
export type AutoCheck = { on: false } | {
  on: true;
  state: 'waiting' | 'ok' | 'error';
  at?: string;
  error?: 'BAD_TOKEN' | 'IP_BLOCKED' | 'ACCOUNT_MISSING' | 'RATE_LIMITED' | 'UNREACHABLE';
};

export const SepayStatus = z.object({
  state: z.enum(['waiting', 'ok', 'error']),
  /** Lúc nhận tin gần nhất, đúng hoặc lỗi theo `state`. */
  at: z.iso.datetime().optional(),
  error: z.enum(['NEED_NEW_KEY', 'BAD_KEY', 'BAD_DATA', 'OTHER_ACCOUNT']).optional(),
});
export type SepayStatus = z.infer<typeof SepayStatus>;

/** Thông tin chuyển khoản cho một đơn còn thiếu tiền. */
export const TransferInfo = z.object({
  bankCode: z.string(),
  /** Số khách chuyển vào: số tài khoản ảo nếu shop có, không thì số tài khoản chính. */
  accountNumber: z.string(),
  accountName: z.string(),
  amount: z.number().int().min(1),
  content: z.string(),
  qrImageUrl: z.url(),
});
export type TransferInfo = z.infer<typeof TransferInfo>;

const gatewayKey = (name: string, provider: GatewayProvider) =>
  z.string().trim().regex(/^[\x21-\x7e]{8,128}$/, `${name} gồm 8–128 ký tự, không dấu cách. Sao chép lại từ trang ${GATEWAY_LABELS[provider]}.`);

/** Nối ZaloPay của shop. Đổi nơi nhận tiền phải nhập lại mật khẩu. */
export const ZaloPayInput = z
  .object({
    appId: z.string().trim().regex(/^[1-9][0-9]{0,8}$/, 'App ID chỉ gồm chữ số, ví dụ 2554'),
    key1: gatewayKey('Key 1', 'zalopay'),
    key2: gatewayKey('Key 2', 'zalopay'),
    password: z.string().min(1, 'Nhập mật khẩu đăng nhập').max(128),
  })
  .strict()
  .refine((v) => v.key1 !== v.key2, { path: ['key2'], message: 'Key 2 đang giống Key 1. Sao chép lại hai khóa.' });
export type ZaloPayInput = z.input<typeof ZaloPayInput>;

/** Nối MoMo của shop, bằng ba thông tin MoMo cấp cho doanh nghiệp. */
export const MoMoInput = z
  .object({
    partnerCode: z.string().trim().regex(/^[A-Za-z0-9_-]{2,50}$/, 'Partner Code chỉ gồm chữ không dấu và số, không dấu cách'),
    accessKey: gatewayKey('Access Key', 'momo'),
    secretKey: gatewayKey('Secret Key', 'momo'),
    password: z.string().min(1, 'Nhập mật khẩu đăng nhập').max(128),
  })
  .strict()
  .refine((v) => v.accessKey !== v.secretKey, { path: ['secretKey'], message: 'Secret Key đang giống Access Key. Sao chép lại hai khóa.' });
export type MoMoInput = z.input<typeof MoMoInput>;

/** Cổng shop đang nối. Khóa không bao giờ được trả lại. */
export const GatewayView = z.object({
  provider: GatewayProvider,
  publicId: z.string(),
  connectedAt: z.iso.datetime(),
  /** Cổng vừa từ chối khóa hoặc chưa cấp quyền mã QR: khách không tạo được mã cho tới khi nối lại. */
  rejected: z.boolean(),
  /** Tiền vẫn về nhưng lời báo của cổng không khớp khóa đã lưu: đơn ghi nhận chậm cho tới khi nối lại. */
  callbackRejected: z.boolean(),
});
export type GatewayView = z.infer<typeof GatewayView>;

export const GatewayList = z.object({
  /** Cổng nền tảng đang mở cho shop nối. */
  available: z.array(GatewayProvider),
  /** Cổng máy chủ đang chạy ở môi trường thử: không có tiền thật. */
  sandbox: z.array(GatewayProvider),
  gateways: z.array(GatewayView),
});
export type GatewayList = z.infer<typeof GatewayList>;

/** Mã trả tiền còn hạn của một đơn. Mini App tự vẽ QR từ `qrContent`. */
export const GatewayPayment = z.object({
  provider: GatewayProvider,
  amount: z.number().int().min(1),
  qrContent: z.string().min(1),
  expiresAt: z.iso.datetime(),
  /** Số giây còn lại theo đồng hồ máy chủ, vì đồng hồ điện thoại khách có thể sai. */
  expiresIn: z.number().int().min(0),
});
export type GatewayPayment = z.infer<typeof GatewayPayment>;

/** Lý do một khoản tiền vào cần người kiểm tra. */
export const PAYMENT_REVIEWS = ['UNMATCHED', 'AMBIGUOUS', 'OVERPAID', 'ORDER_CLOSED', 'OTHER_ACCOUNT', 'AMOUNT_MISMATCH', 'ALREADY_MARKED'] as const;
export const PaymentReview = z.enum(PAYMENT_REVIEWS);
export type PaymentReview = z.infer<typeof PaymentReview>;
export const PAYMENT_REVIEW_LABELS: Record<PaymentReview, string> = {
  UNMATCHED: 'Không tìm thấy mã đơn trong nội dung',
  AMBIGUOUS: 'Nội dung có nhiều mã đơn',
  OVERPAID: 'Chuyển dư so với đơn',
  ORDER_CLOSED: 'Đơn đã hủy',
  OTHER_ACCOUNT: 'Vào tài khoản khác tài khoản đang cài',
  AMOUNT_MISMATCH: 'Số tiền nhận khác số tiền của mã',
  ALREADY_MARKED: 'Đơn đã được bấm "Đã nhận tiền" trước đó',
};
/** Khoản chưa cộng đồng nào vào đơn, nên còn cộng tay được. */
export const ASSIGNABLE_REVIEWS: readonly PaymentReview[] = ['UNMATCHED', 'AMBIGUOUS', 'ORDER_CLOSED', 'OTHER_ACCOUNT', 'ALREADY_MARKED'];

/** Việc người của shop đã làm với một khoản tiền; hoàn tác được. */
export const PaymentHandling = z.object({
  id: z.uuid(),
  kind: z.enum(['ASSIGN', 'DISMISS']),
  by: z.string(),
  at: z.iso.datetime(),
  /** Đơn được cộng và số đã cộng, khi `kind` là ASSIGN. */
  orderCode: z.string().optional(),
  amount: z.number().int().min(1).optional(),
});
export type PaymentHandling = z.infer<typeof PaymentHandling>;

export const AssignPaymentInput = z.object({ orderCode: z.string().trim().toUpperCase().min(1, 'Chọn đơn hàng').max(20) }).strict();
export type AssignPaymentInput = z.input<typeof AssignPaymentInput>;

/** `amount` là số còn thiếu người dùng đang thấy; khác số hiện tại thì từ chối để xem lại. */
export const ReceivedInput = z.object({ amount: z.number().int().min(1) }).strict();
export type ReceivedInput = z.input<typeof ReceivedInput>;

/** Đơn còn thiếu tiền, để chọn khi cộng tay một khoản. */
export const AssignableOrder = z.object({
  code: z.string(),
  customerName: z.string(),
  remaining: z.number().int().min(1),
  createdAt: z.iso.datetime(),
  /** Nội dung chuyển khoản có mã đơn này, hoặc số tiền bằng đúng số còn thiếu. */
  likely: z.boolean(),
});
export type AssignableOrder = z.infer<typeof AssignableOrder>;

export const BankTransaction = z.object({
  backfilled: z.boolean(),
  id: z.uuid(),
  /** Tiền vào từ đâu. `content` là nội dung chuyển khoản hoặc mã giao dịch bên cổng. */
  source: z.enum(['bank', ...GATEWAY_PROVIDERS]),
  amount: z.number().int().min(1),
  content: z.string(),
  /** Số tài khoản, hoặc mã ứng dụng của shop bên cổng. */
  accountNumber: z.string(),
  /** Số tài khoản ảo nhận tiền, nếu SePay có báo. */
  vaNumber: z.string().optional(),
  paidAt: z.iso.datetime(),
  orderCode: z.string().optional(),
  review: PaymentReview.optional(),
  /** Nhiều khả năng là tiền của một đơn và chưa ai xử lý. Tiền không liên quan đơn nào thì không tính. */
  needsCheck: z.boolean(),
  handled: PaymentHandling.optional(),
});
export type BankTransaction = z.infer<typeof BankTransaction>;
