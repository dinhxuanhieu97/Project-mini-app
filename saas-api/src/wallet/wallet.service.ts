import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { transferPrefix } from '@saas/schema';
import { ApiError, badRequest } from '../common/errors';
import { DbService } from '../db/db.service';
import { SepayWebhook, hashWebhookKey, paidInto, sepayQrUrl, verifyApiKeyHeader } from '../payments/sepay';
import { WALLET_OPTIONS } from '../tokens';

/** 1 Credit = 1.000đ (S84). Tiền lẻ dưới 1.000đ không quy đổi. */
export const CREDIT_VND = 1000;

/** Tài khoản ngân hàng của nền tảng nhận tiền nạp ví. null = chưa cấu hình, tắt nạp. */
export interface WalletOptions {
  account: { bankCode: string; accountNumber: string; vaNumber?: string; accountName: string; webhookKeyHash: string } | null;
  /** Thuế suất VAT (%) đã gồm trong tiền nạp; null = không chịu thuế. Chốt vào hóa đơn lúc nhận tiền. */
  vatRate: number | null;
}

type ReceivingAccount = Omit<NonNullable<WalletOptions['account']>, 'webhookKeyHash'>;

/** `PLATFORM_VAT_RATE`: bỏ trống = 10; "KCT" = không chịu thuế; số từ 0 đến dưới 100. */
export function parseVatRate(v: string | undefined): number | null {
  const t = (v ?? '').trim();
  if (t === '') return 10;
  if (/^(kct|none)$/i.test(t)) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) throw new Error(`PLATFORM_VAT_RATE không hợp lệ: ${t}`);
  return Number(t);
}

export const platformAccount = (a: { bankCode: string; accountNumber: string; vaNumber?: string; accountName: string; webhookKey: string }) => ({
  bankCode: a.bankCode,
  accountNumber: a.accountNumber,
  ...(a.vaNumber ? { vaNumber: a.vaNumber } : {}),
  accountName: a.accountName,
  webhookKeyHash: hashWebhookKey(a.webhookKey),
});

/** Mã nạp trong nội dung chuyển khoản; ngân hàng có thể đổi hoa thường, thêm dấu cách hay chữ khác vào trước. */
export function extractTopupCodes(...texts: (string | null | undefined)[]): string[] {
  const found = new Set<string>();
  for (const t of texts) {
    const compact = (t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    for (const m of compact.matchAll(/(?=NAP([0-9A-F]{10}))/g)) found.add(`NAP${m[1]}`);
  }
  return [...found];
}

export interface LedgerEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  kind: 'topup' | 'addon' | 'adjust';
  note: string;
  createdAt: string;
}

/** Thông tin chuyển khoản vào tài khoản của nền tảng. */
export interface TopupInfo {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  content: string;
  qrUrl: string;
}

export interface WalletView {
  balance: number;
  /** Số đồng cho 1 Credit. */
  creditVnd: number;
  /** null khi người xem chưa xác minh email. */
  topupCode: string | null;
  /** Người xem đã xác minh email chưa; chưa thì không có `topup` (S87). */
  emailVerified: boolean;
  /** null = nền tảng chưa mở nạp tiền, hoặc người xem chưa xác minh email. */
  topup: TopupInfo | null;
  ledger: LedgerEntry[];
}

const LEDGER_LIMIT = 50;
const webhookDenied = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Webhook không hợp lệ');

@Injectable()
export class WalletService {
  constructor(
    private readonly db: DbService,
    @Inject(WALLET_OPTIONS) private readonly opts: WalletOptions,
  ) {}

  /** Bảng từng có dữ liệu thì chỉ bản đang hoạt động được nhận tiền, kể cả khi env vẫn còn. */
  async receivingAccount(c: PoolClient, webhook?: { header: string; hash: string }): Promise<ReceivingAccount | null> {
    const { managed, verified, bankCode, accountNumber, accountName, vaNumber } =
      (await c.query('SELECT * FROM wallet_bank($1)', [webhook?.hash ?? null])).rows[0];
    if (!managed) {
      const env = this.opts.account;
      if (webhook && (!env || !verifyApiKeyHeader(webhook.header, env.webhookKeyHash))) throw webhookDenied();
      return env;
    }
    if (webhook && !verified) throw webhookDenied();
    return accountNumber ? { bankCode, accountNumber, accountName, vaNumber } : null;
  }

  /** Cách chuyển khoản để tiền vào ví của shop có mã nạp này; `amount` 0 thì QR không điền số tiền. */
  topupInfo(a: ReceivingAccount | null, topupCode: string, amount: number): TopupInfo | null {
    if (!a) return null;
    const number = a.vaNumber ?? a.accountNumber;
    const content = transferPrefix(a.bankCode) + topupCode;
    return {
      bankCode: a.bankCode,
      accountNumber: number,
      accountName: a.accountName,
      content,
      qrUrl: sepayQrUrl(a.bankCode, number, amount, content),
    };
  }

  /** Số dư, cách nạp, 50 dòng sổ cái gần nhất. `amount` để dựng QR điền sẵn số tiền. */
  view(merchantId: string, amount?: number, emailVerified = true): Promise<WalletView> {
    return this.db.withMerchant(merchantId, async (c) => {
      const w = (await c.query('SELECT topup_code, balance FROM wallet_open()')).rows[0];
      const ledger = await c.query('SELECT id, delta, balance_after, kind, note, created_at FROM credit_ledger ORDER BY created_at DESC, id DESC LIMIT $1', [LEDGER_LIMIT]);
      return {
        balance: Number(w.balance),
        creditVnd: CREDIT_VND,
        topupCode: emailVerified ? w.topup_code : null,
        emailVerified,
        topup: emailVerified ? this.topupInfo(await this.receivingAccount(c), w.topup_code, amount ?? 0) : null,
        ledger: ledger.rows.map((r) => ({
          id: r.id,
          delta: Number(r.delta),
          balanceAfter: Number(r.balance_after),
          kind: r.kind,
          note: r.note,
          createdAt: new Date(r.created_at).toISOString(),
        })),
      };
    });
  }

  /** Webhook SePay của tài khoản nền tảng. Kiểm khóa trước khi đọc nội dung; SePay gửi lặp thì không cộng lần hai. */
  async ingest(authorization: string | undefined, body: unknown): Promise<string> {
    const key = /^Apikey\s+(\S+)\s*$/i.exec(authorization ?? '')?.[1];
    if (!authorization || !key) throw webhookDenied();
    const hash = hashWebhookKey(key);
    return this.db.withContext({}, async (c) => {
      // Không cho đổi số tài khoản hoặc khóa giữa lúc xác minh và ghi tiền.
      await c.query('SELECT pg_advisory_xact_lock_shared(590,1)');
      const retired = (await c.query('SELECT wallet_retired_key($1) AS retired', [hash])).rows[0].retired;
      const a = retired ? null : await this.receivingAccount(c, { header: authorization, hash });
      if (!retired && !a) throw webhookDenied();
      const parsed = SepayWebhook.safeParse(body);
      if (!parsed.success) throw badRequest('Dữ liệu giao dịch không hợp lệ');
      const t = parsed.data;
      if (t.direction !== 'in' || t.amount <= 0) return 'ignored';
      const at = new Date(Math.min(t.transactionAt.getTime(), Date.now()));
      const r = await c.query('SELECT wallet_topup($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) AS status', [
        key,
        t.providerTxnId,
        t.accountNumber,
        // Hàm DB chỉ so một số tài khoản: tiền vào số VA của nền tảng thì coi số chính SePay báo là đúng.
        a && paidInto(t, a) ? t.accountNumber : a?.accountNumber,
        t.amount,
        t.content,
        t.referenceCode,
        at,
        extractTopupCodes(t.code, t.content),
        this.opts.vatRate,
      ]).catch((e) => {
        // Khóa đúng ở cấu hình API nhưng DB chưa đồng bộ (chưa chạy migrate sau khi đổi khóa).
        if (e?.code === '28000') throw webhookDenied();
        throw e;
      });
      return r.rows[0].status;
    });
  }
}
