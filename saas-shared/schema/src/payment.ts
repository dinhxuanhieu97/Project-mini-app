/**
 * Chuyển khoản VietQR tự đối soát (SePay). Mỗi shop dùng tài khoản ngân hàng của chính mình:
 * tiền đi thẳng vào tài khoản shop, nền tảng không giữ tiền (ADR-001 D3).
 */
import { z } from 'zod';

export const PAYMENT_METHODS = ['cod', 'bank'] as const;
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

export const BankCode = z.string().trim().regex(/^[A-Za-z0-9]{2,20}$/, 'Mã ngân hàng gồm 2–20 chữ hoặc số, ví dụ MBBank');
export const AccountNumber = z.string().trim().regex(/^[0-9A-Za-z]{4,30}$/, 'Số tài khoản gồm 4–30 chữ số hoặc chữ cái, không dấu cách');

/** Đổi nơi nhận tiền phải nhập lại mật khẩu. */
export const PaymentAccountInput = z
  .object({
    bankCode: BankCode,
    accountNumber: AccountNumber,
    accountName: z.string().trim().min(1, 'Nhập tên chủ tài khoản').max(120).refine((v) => !v.includes('@'), 'Nhập tên trên tài khoản ngân hàng, không phải email'),
    password: z.string().min(1, 'Nhập mật khẩu đăng nhập').max(128),
  })
  .strict();
export type PaymentAccountInput = z.input<typeof PaymentAccountInput>;

export const PaymentAccount = z.object({
  bankCode: z.string(),
  accountNumber: z.string(),
  accountName: z.string(),
  updatedAt: z.iso.datetime(),
});
export type PaymentAccount = z.infer<typeof PaymentAccount>;

/** Thông tin chuyển khoản cho một đơn còn thiếu tiền. */
export const TransferInfo = z.object({
  bankCode: z.string(),
  accountNumber: z.string(),
  accountName: z.string(),
  amount: z.number().int().min(1),
  content: z.string(),
  qrImageUrl: z.url(),
});
export type TransferInfo = z.infer<typeof TransferInfo>;

/** Lý do một khoản tiền vào cần người kiểm tra. */
export const PAYMENT_REVIEWS = ['UNMATCHED', 'AMBIGUOUS', 'OVERPAID', 'ORDER_CLOSED', 'OTHER_ACCOUNT'] as const;
export const PaymentReview = z.enum(PAYMENT_REVIEWS);
export type PaymentReview = z.infer<typeof PaymentReview>;
export const PAYMENT_REVIEW_LABELS: Record<PaymentReview, string> = {
  UNMATCHED: 'Không tìm thấy mã đơn trong nội dung',
  AMBIGUOUS: 'Nội dung có nhiều mã đơn',
  OVERPAID: 'Chuyển dư so với đơn',
  ORDER_CLOSED: 'Đơn đã hủy',
  OTHER_ACCOUNT: 'Vào tài khoản khác tài khoản đang cài',
};

export const BankTransaction = z.object({
  id: z.uuid(),
  amount: z.number().int().min(1),
  content: z.string(),
  accountNumber: z.string(),
  paidAt: z.iso.datetime(),
  orderCode: z.string().optional(),
  review: PaymentReview.optional(),
});
export type BankTransaction = z.infer<typeof BankTransaction>;
