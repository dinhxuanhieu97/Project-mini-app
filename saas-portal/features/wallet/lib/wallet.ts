/** Ví Credit (API `manage/wallet`). 1 Credit = 1.000đ, giá đã gồm VAT, Credit không hoàn lại thành tiền (S84). Mã thuần, có test. */

export const CREDIT_VND = 1000;

export interface LedgerEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  kind: 'topup' | 'addon' | 'adjust';
  note: string;
  createdAt: string;
}

export interface WalletView {
  balance: number;
  creditVnd: number;
  /** null khi người xem chưa xác minh email. */
  topupCode: string | null;
  /** Chưa xác minh email thì không có thông tin chuyển khoản (S87). */
  emailVerified: boolean;
  topup: { bankCode: string; accountNumber: string; accountName: string; content: string; qrUrl: string } | null;
  ledger: LedgerEntry[];
}

export const TOPUP_PRESETS = [200_000, 500_000, 1_000_000, 2_000_000] as const;
export const TOPUP_MAX = 1_000_000_000;

export const KIND_LABEL: Record<LedgerEntry['kind'], string> = { topup: 'Nạp tiền', addon: 'Mua tiện ích', adjust: 'Điều chỉnh' };

export const formatCredit = (n: number) => `${n.toLocaleString('vi-VN')} Credit`;

/** "+300.000" hoặc "−499.000" (dấu trừ thật để đọc rõ). */
export const formatDelta = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n).toLocaleString('vi-VN')}`;

/** "500.000", "500000", "500.000đ" → 500000. null nếu trống; NaN nếu không phải bội số của 1.000đ. */
export function parseAmount(input: string): number | null {
  const t = input.replace(/[\s.,]/g, '').replace(/(đ|d|vnd)$/i, '');
  if (t === '') return null;
  if (!/^\d{1,10}$/.test(t)) return Number.NaN;
  const n = Number(t);
  return n > 0 && n <= TOPUP_MAX && n % CREDIT_VND === 0 ? n : Number.NaN;
}

/** Còn thiếu bao nhiêu để mua; 0 nếu đủ. */
export const shortfall = (balance: number, price: number) => Math.max(0, price - balance);

/** Số Credit nhận được khi chuyển `vnd` đồng. */
export const creditsFor = (vnd: number) => Math.floor(vnd / CREDIT_VND);

export const formatVnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Giá tiện ích ra tiền: 149 Credit → "149.000đ". */
export const creditToVnd = (credits: number) => formatVnd(credits * CREDIT_VND);
