/** Quản trị nền tảng: tiền nạp ví cần xử lý tay (API `platform/topups`). Mã thuần, có test. Trang này chỉ người vận hành dùng nên luôn là tiếng Việt. */
import { viFormat } from '../../../lib/i18n/format';
import type { RevisionAction } from '../../wallet/lib/billing';

export interface PlatformTopup {
  id: string;
  amount: number;
  content: string;
  accountNumber: string;
  referenceCode: string | null;
  transactionAt: string;
  receivedAt: string;
  review: 'UNMATCHED' | 'AMBIGUOUS' | 'OTHER_ACCOUNT' | 'TOO_SMALL';
  resolution: 'ASSIGNED' | 'REFUNDED' | 'IGNORED' | null;
  merchantName: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  note: string | null;
}

export const REVIEW_TEXT: Record<PlatformTopup['review'], string> = {
  UNMATCHED: 'Không có mã nạp',
  AMBIGUOUS: 'Chứa mã của nhiều shop',
  OTHER_ACCOUNT: 'Vào tài khoản khác',
  TOO_SMALL: 'Dưới 1.000đ, không đổi được Credit',
};

export const RESOLUTION_TEXT: Record<NonNullable<PlatformTopup['resolution']>, string> = {
  ASSIGNED: 'Đã cộng cho shop',
  REFUNDED: 'Đã hoàn tiền',
  IGNORED: 'Bỏ qua',
};

/** Mã nạp gõ tay: bỏ khoảng trắng và dấu, viết hoa. null nếu không đúng dạng NAP + 10 ký tự. */
export function normalizeCode(input: string): string | null {
  const t = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^NAP[0-9A-F]{10}$/.test(t) ? t : null;
}

/** Gợi ý mã nạp có trong nội dung chuyển khoản (giao dịch chứa mã của nhiều shop). */
export function codesIn(content: string): string[] {
  const compact = content.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return [...new Set([...compact.matchAll(/(?=NAP([0-9A-F]{10}))/g)].map((m) => `NAP${m[1]}`))];
}

export const REVISION_TEXT: Record<RevisionAction, string> = {
  REPLACED: 'Bị thay thế bởi hóa đơn hiện tại',
  CORRECTED: 'Sửa số ghi nhầm',
};

/** "số 1, ký hiệu 1C26TAA, ngày 06/12/2026". */
export const invoiceRef = (series: string, no: string, issuedOn: string) =>
  `số ${no}, ký hiệu ${series}, ngày ${viFormat.day(issuedOn)}`;

export const vatText = (rate: number | null) => (rate === null ? 'Không chịu thuế' : `VAT ${rate.toLocaleString('vi-VN')}%`);
