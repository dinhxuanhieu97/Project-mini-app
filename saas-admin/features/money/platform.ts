export interface BillingProfile {
  buyerType: 'company' | 'personal';
  taxCode: string | null;
  legalName: string;
  address: string;
  email: string;
}

export interface Invoice {
  id: string;
  credits: number;
  totalVnd: number;
  vatRate: number | null;
  pretaxVnd: number;
  vatVnd: number;
  paidAt: string;
  status: 'PENDING' | 'ISSUED';
  invoiceSeries: string | null;
  invoiceNo: string | null;
  issuedOn: string | null;
  /** Hóa đơn đã bị thay thế bằng hóa đơn này, cũ nhất trước. */
  replaces: { series: string; no: string; issuedOn: string }[];
}

export interface PlatformInvoice extends Invoice {
  merchantName: string;
  buyer: BillingProfile | null;
  issuedBy: string | null;
  overdue: boolean;
  history: { action: RevisionAction; series: string; no: string; issuedOn: string; reason: string; by: string; at: string }[];
}

export type RevisionAction = 'REPLACED' | 'CORRECTED';

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (ô ngày xuất hóa đơn). */
export function todayVn(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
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
  AMBIGUOUS: 'Chứa mã của nhiều cửa hàng',
  OTHER_ACCOUNT: 'Vào tài khoản khác',
  TOO_SMALL: 'Dưới 1.000đ, không đổi được Credit',
};

export const RESOLUTION_TEXT: Record<NonNullable<PlatformTopup['resolution']>, string> = {
  ASSIGNED: 'Đã cộng cho cửa hàng',
  REFUNDED: 'Đã hoàn tiền',
  IGNORED: 'Bỏ qua',
};

/** Mã nạp gõ tay: bỏ khoảng trắng và dấu, viết hoa. null nếu không đúng dạng NAP + 10 ký tự. */
export function normalizeCode(input: string): string | null {
  const t = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^NAP[0-9A-F]{10}$/.test(t) ? t : null;
}

/** Gợi ý mã nạp có trong nội dung chuyển khoản (giao dịch chứa mã của nhiều cửa hàng). */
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
  `số ${no}, ký hiệu ${series}, ngày ${new Date(issuedOn).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`;

export const vatText = (rate: number | null) => (rate === null ? 'Không chịu thuế' : `VAT ${rate.toLocaleString('vi-VN')}%`);
