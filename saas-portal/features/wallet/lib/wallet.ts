/** Ví Credit (API `manage/wallet`). 1 Credit = 1.000đ, giá đã gồm VAT, Credit không hoàn lại thành tiền (S84). Mã thuần, có test. */

import type { Format } from '../../../lib/i18n/format';

export const CREDIT_VND = 1000;

export interface LedgerEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  kind: 'topup' | 'addon' | 'adjust';
  note: string;
  createdAt: string;
}

export function ledgerKind(entry: Pick<LedgerEntry, 'kind' | 'delta'>) {
  return entry.kind === 'adjust' ? (entry.delta > 0 ? 'added' : 'deducted') : entry.kind;
}

/** Cách chuyển khoản vào tài khoản của nền tảng. */
export interface TopupInfo {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  content: string;
  qrUrl: string;
}

export interface WalletView {
  balance: number;
  creditVnd: number;
  /** null khi người xem chưa xác minh email. */
  topupCode: string | null;
  /** Chưa xác minh email thì không có thông tin chuyển khoản (S87). */
  emailVerified: boolean;
  topup: TopupInfo | null;
  ledger: LedgerEntry[];
}

export const TOPUP_PRESETS = [200_000, 500_000, 1_000_000, 2_000_000] as const;
export const TOPUP_MAX = 1_000_000_000;

export const formatCredit = (n: number, f: Format) => `${f.number(n)} Credit`;

/** "+300.000" hoặc "−499.000" (dấu trừ thật để đọc rõ). */
export const formatDelta = (n: number, f: Format) => `${n > 0 ? '+' : '−'}${f.number(Math.abs(n))}`;

/** "500.000", "500000", "500.000đ" → 500000. null nếu trống; NaN nếu không phải bội số của 1.000đ. */
export function parseAmount(input: string): number | null {
  const t = input.replace(/[\s.,]/g, '').replace(/(đ|d|vnd)$/i, '');
  if (t === '') return null;
  if (!/^\d{1,10}$/.test(t)) return Number.NaN;
  const n = Number(t);
  return n > 0 && n <= TOPUP_MAX && n % CREDIT_VND === 0 ? n : Number.NaN;
}

/** Số Credit nhận được khi chuyển `vnd` đồng. */
export const creditsFor = (vnd: number) => Math.floor(vnd / CREDIT_VND);

/** Giá tiện ích ra tiền: 149 Credit → "149.000đ". */
export const creditToVnd = (credits: number, f: Format) => f.vnd(credits * CREDIT_VND);
