import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';

/** Thông tin xuất hóa đơn và hóa đơn tiền nạp (API `manage/billing`, `platform/invoices`). Mã thuần, có test. */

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

export const vatText = (rate: number | null, t: T<'wallet'>, f: Format) => (rate === null ? t('billing.noTax') : t('billing.vat', { rate: f.number(rate) }));

const TAX_CODE = /^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$/;

/** Bỏ khoảng trắng: "0312 345 678" → "0312345678". */
export const normalizeTaxCode = (s: string) => s.replace(/\s/g, '');

export type BillingErrors = Partial<Record<keyof BillingProfile, string>>;

/** Kiểm tra trước khi gửi, cùng luật với API. */
export function validateBilling(p: BillingProfile, t: T<'wallet'>): BillingErrors {
  const e: BillingErrors = {};
  const tax = normalizeTaxCode(p.taxCode ?? '');
  if (tax && !TAX_CODE.test(tax)) e.taxCode = t('billing.error.taxCode');
  else if (p.buyerType === 'company' && !tax) e.taxCode = t('billing.error.taxCodeMissing');
  if (!p.legalName.trim()) e.legalName = t(p.buyerType === 'company' ? 'billing.error.companyName' : 'billing.error.personName');
  if (!p.address.trim()) e.address = t('billing.error.address');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e.email = t('billing.error.email');
  return e;
}

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (ô ngày xuất hóa đơn). */
export function todayVn(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
