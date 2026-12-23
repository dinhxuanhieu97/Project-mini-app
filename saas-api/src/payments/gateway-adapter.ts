import type { GatewayProvider } from '@saas/schema';
import { timingSafeEqual } from 'node:crypto';

/** Khóa một cổng của một shop, đã giải mã. `publicId` là mã không bí mật (App ID, Partner Code). */
export interface GatewayKeys {
  publicId: string;
  secrets: Record<string, string>;
}

export interface PaymentRequest {
  /** Mã khoản tiền phía mình, duy nhất trong shop. */
  ref: string;
  amount: number;
  description: string;
  callbackUrl: string;
  /** Trang khách thấy nếu cổng đưa họ quay lại. Không dùng để ghi nhận tiền. */
  returnUrl: string;
  expiresInSeconds: number;
  now: Date;
}

export interface PaidNotice {
  amount: number;
  /** Mã giao dịch bên cổng. */
  txnId: string | null;
  paidAt: Date | null;
}

/** `rejected`: lỗi ở khóa hoặc quyền của shop, chủ shop phải sửa. `amount`: cổng không nhận số tiền này. */
export type CreateResult = { ok: true; qr: string } | { ok: false; rejected: boolean; amount?: boolean };
/** `unknown`: chưa kết luận được, phải hỏi lại. Chỉ trả `unpaid` khi chắc chắn. */
export type QueryResult = { state: 'paid'; notice: PaidNotice } | { state: 'unpaid' | 'unknown' };

/** Lời báo CHƯA tin: chỉ dùng `ref` để tìm khóa, rồi phải qua `verify`. */
export interface Callback {
  ref: string;
  verify: (keys: GatewayKeys) => boolean;
  /** Trống: lời báo thật nhưng không phải tiền về. */
  notice: PaidNotice | null;
}

/** Phần riêng của từng cổng. Luồng tiền, khóa dòng và hỏi lại nằm ở `GatewaysService`, dùng chung. */
export interface GatewayAdapter {
  provider: GatewayProvider;
  /** Lời gọi ra ngoài chờ tối đa bao lâu. */
  timeoutMs: number;
  /** Câu báo khi cổng không nhận khóa lúc lưu. */
  rejectedText: string;
  newRef(orderCode: string, now: Date, random: string): string;
  checkKeys(k: GatewayKeys, ref: string): Promise<'ok' | 'rejected' | 'unreachable'>;
  create(k: GatewayKeys, o: PaymentRequest): Promise<CreateResult>;
  query(k: GatewayKeys, ref: string): Promise<QueryResult>;
}

/** So hai chữ ký hex mà không lộ vị trí sai qua thời gian. */
export function sameMac(expected: string, got: unknown): boolean {
  if (typeof got !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got.toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}
