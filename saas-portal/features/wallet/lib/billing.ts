import { viFormat } from '../../../lib/i18n/format';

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

export const REVISION_TEXT: Record<RevisionAction, string> = {
  REPLACED: 'Bị thay thế bởi hóa đơn hiện tại',
  CORRECTED: 'Sửa số ghi nhầm',
};

/** "số 1, ký hiệu 1C26TAA, ngày 06/12/2026". */
export const invoiceRef = (series: string, no: string, issuedOn: string) =>
  `số ${no}, ký hiệu ${series}, ngày ${viFormat.day(issuedOn)}`;

export const STATUS_TEXT: Record<Invoice['status'], string> = { PENDING: 'Chờ xuất', ISSUED: 'Đã xuất' };

export const vatText = (rate: number | null) => (rate === null ? 'Không chịu thuế' : `VAT ${rate.toLocaleString('vi-VN')}%`);

const TAX_CODE = /^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$/;

/** Bỏ khoảng trắng: "0312 345 678" → "0312345678". */
export const normalizeTaxCode = (s: string) => s.replace(/\s/g, '');

export type BillingErrors = Partial<Record<keyof BillingProfile, string>>;

/** Kiểm tra trước khi gửi, cùng luật với API. */
export function validateBilling(p: BillingProfile): BillingErrors {
  const e: BillingErrors = {};
  const tax = normalizeTaxCode(p.taxCode ?? '');
  if (tax && !TAX_CODE.test(tax)) e.taxCode = 'Mã số thuế gồm 10 số, 10 số kèm "-" và 3 số, hoặc 12 số.';
  else if (p.buyerType === 'company' && !tax) e.taxCode = 'Doanh nghiệp cần mã số thuế.';
  if (!p.legalName.trim()) e.legalName = p.buyerType === 'company' ? 'Nhập tên công ty theo đăng ký kinh doanh.' : 'Nhập họ tên người mua.';
  if (!p.address.trim()) e.address = 'Nhập địa chỉ.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e.email = 'Email nhận hóa đơn chưa đúng.';
  return e;
}

/** Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (ô ngày xuất hóa đơn). */
export function todayVn(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
