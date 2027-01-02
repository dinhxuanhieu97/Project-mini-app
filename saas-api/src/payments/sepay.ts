// Chép chọn lọc từ PNTicket (apps/api/src/payments/sepay.ts), đổi sang mã đơn và lỗi của dự án này.
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { CODE_ALPHABET, CODE_LENGTH, CODE_PREFIX } from '../orders/code';

/** Giao dịch ngân hàng đã chuẩn hóa từ webhook SePay. */
export interface BankTransfer {
  providerTxnId: string;
  accountNumber: string;
  /** Số tài khoản ảo (VA) khách chuyển vào, hoặc mã TKP; null khi tiền vào thẳng tài khoản chính. */
  subAccount: string | null;
  direction: 'in' | 'out';
  amount: number;
  content: string;
  referenceCode: string | null;
  /** Mã thanh toán SePay tự nhận diện từ nội dung (nếu đã cấu hình tiền tố), có thể null. */
  code: string | null;
  transactionAt: Date;
}

/** Số tiền: SePay có lúc gửi số, có lúc gửi chuỗi "19689000.00". Chỉ nhận số nguyên VND không âm. */
export const amountSchema = z.union([z.number(), z.string().regex(/^\d+(\.0+)?$/)]).transform((v, ctx) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 0) {
    ctx.addIssue({ code: 'custom', message: 'Số tiền phải là số nguyên VND' });
    return z.NEVER;
  }
  return n;
});

/** Các số tài khoản (chính và VA) mà tiền này đi vào, viết hoa để so khớp. */
export const receivingNumbers = (t: Pick<BankTransfer, 'accountNumber' | 'subAccount'>): string[] =>
  [t.accountNumber, t.subAccount].filter((n): n is string => !!n).map((n) => n.toUpperCase());

/** Tiền vào đúng tài khoản đang cài, theo số chính hoặc số VA. */
export const paidInto = (t: Pick<BankTransfer, 'accountNumber' | 'subAccount'>, account: { accountNumber: string; vaNumber?: string | null }): boolean =>
  receivingNumbers(t).some((n) => n === account.accountNumber.toUpperCase() || n === account.vaNumber?.toUpperCase());

/** "2026-11-04 14:02:37" theo giờ Việt Nam (UTC+7) → Date. Trả null nếu không phải thời điểm có thật. */
export function parseVnDateTime(text: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  const ms = Date.UTC(y, mo - 1, d, h - 7, mi, s);
  const check = new Date(ms + 7 * 3600_000);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
  return new Date(ms);
}

export const SepayWebhook = z
  .looseObject({
    id: z.union([z.number().int().nonnegative(), z.string().regex(/^[\w.-]{1,64}$/)]).transform(String),
    transactionDate: z.string().transform((s, ctx) => {
      const date = parseVnDateTime(s);
      if (!date) {
        ctx.addIssue({ code: 'custom', message: 'Thời gian giao dịch không hợp lệ' });
        return z.NEVER;
      }
      return date;
    }),
    accountNumber: z.string().regex(/^[0-9A-Za-z]{4,30}$/),
    // Trường phụ: dạng lạ thì bỏ qua, không vì nó mà từ chối cả giao dịch.
    subAccount: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().max(100)).nullish().catch(null),
    code: z.string().max(100).nullish(),
    content: z.string().max(1000).nullish(),
    transferType: z.enum(['in', 'out']),
    transferAmount: amountSchema,
    referenceCode: z.string().max(200).nullish(),
  })
  .transform((p): BankTransfer => ({
    providerTxnId: p.id,
    accountNumber: p.accountNumber,
    subAccount: p.subAccount || null,
    direction: p.transferType,
    amount: p.transferAmount,
    content: p.content ?? '',
    referenceCode: p.referenceCode || null,
    code: p.code || null,
    transactionAt: p.transactionDate,
  }));

export function hashWebhookKey(key: string): string {
  return createHash('sha256').update(`sepay-webhook:v1:${key}`).digest('hex');
}

/** SePay (xác thực "API Key"): header `Authorization: Apikey <API_KEY>`. So khớp dạng băm, thời gian hằng. */
export function verifyApiKeyHeader(header: string | undefined, storedHash: string): boolean {
  const m = /^Apikey\s+(\S+)\s*$/i.exec(header ?? '');
  if (!m) return false;
  const given = Buffer.from(hashWebhookKey(m[1]!));
  const expected = Buffer.from(storedHash);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Tìm mã đơn trong nội dung chuyển khoản. Ngân hàng có thể đổi chữ hoa/thường, thêm bớt dấu cách
 * hoặc dính chữ khác vào trước mã, nên không dựa vào ranh giới từ. Ứng viên thừa bị loại khi tra DB.
 */
export function extractOrderCodes(content: string, providerCode?: string | null): string[] {
  const found = new Set<string>();
  const pattern = new RegExp(`(?=${CODE_PREFIX}([${CODE_ALPHABET}]{${CODE_LENGTH}}))`, 'g');
  for (const text of [providerCode ?? '', content]) {
    const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    for (const m of compact.matchAll(pattern)) found.add(`${CODE_PREFIX}-${m[1]}`);
  }
  return [...found];
}

/**
 * Ảnh QR chuyển khoản (VietQR) do SePay tạo, như PNTicket đang dùng: app ngân hàng quét là điền sẵn
 * số tiền và nội dung. Số tài khoản, số tiền và mã đơn đi trên URL tới qr.sepay.vn.
 */
export function sepayQrUrl(bankCode: string, accountNumber: string, amount: number, content: string): string {
  const q = new URLSearchParams({ acc: accountNumber, bank: bankCode, amount: String(amount), des: content });
  return `https://qr.sepay.vn/img?${q.toString()}`;
}
