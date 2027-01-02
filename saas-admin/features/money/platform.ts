import type { Translate } from '../../lib/i18n/messages';
import type { Format } from '../../lib/i18n/format';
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

export interface PlatformTopup {
  backfilled: boolean;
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

export const invoiceRef = (t: Translate, f: Format, series: string, no: string, issuedOn: string) =>
  t('invoices.ref', { no, series, date: f.day(issuedOn) });

export const vatText = (t: Translate, f: Format, rate: number | null) =>
  rate === null ? t('invoices.noTax') : t('invoices.vat', { rate: f.number(rate) });
