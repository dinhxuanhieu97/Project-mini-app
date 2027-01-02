import { forbidden, type PlatformContext } from './platform-admin.guard';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuthService } from '../auth/auth.service';
import { ApiError, badRequest } from '../common/errors';
import { DbService } from '../db/db.service';
import { WALLET_OPTIONS } from '../tokens';
import { toInvoice, toProfile, type BillingProfile, type ShopInvoice } from '../wallet/billing.service';
import type { WalletOptions } from '../wallet/wallet.service';
import { INVOICE_OVERDUE_HOURS } from '../alerts/invoice-reminders.service';

export type TopupReview = 'UNMATCHED' | 'AMBIGUOUS' | 'OTHER_ACCOUNT' | 'TOO_SMALL';
export type TopupResolution = 'ASSIGNED' | 'REFUNDED' | 'IGNORED';

export interface PlatformTopup {
  backfilled: boolean;
  id: string;
  amount: number;
  content: string;
  accountNumber: string;
  referenceCode: string | null;
  transactionAt: string;
  receivedAt: string;
  review: TopupReview;
  resolution: TopupResolution | null;
  merchantName: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  note: string | null;
}

const Note = z.string().trim().min(1, 'Ghi chú lý do').max(300);
const AssignInput = z.object({ code: z.string().trim().regex(/^NAP[0-9A-F]{10}$/i, 'Mã nạp có dạng NAP + 10 ký tự'), note: Note, password: z.string().min(1).max(200) });
const CloseInput = z.object({ resolution: z.enum(['REFUNDED', 'IGNORED']), note: Note, password: z.string().min(1).max(200) });

/** Hóa đơn chờ xuất hoặc đã xuất, kèm tên shop và thông tin người mua để kế toán nhập vào phần mềm hóa đơn. */
export interface PlatformInvoice extends ShopInvoice {
  merchantName: string;
  /** Chờ xuất: thông tin hiện tại của shop. Đã xuất: bản chụp lúc xuất. null = shop chưa khai. */
  buyer: BillingProfile | null;
  issuedBy: string | null;
  /** Chờ xuất quá INVOICE_OVERDUE_HOURS. */
  overdue: boolean;
  /** Số đã ghi trước đây: thay thế hoặc sửa ghi nhầm, cũ nhất trước. */
  history: { action: 'REPLACED' | 'CORRECTED'; series: string; no: string; issuedOn: string; reason: string; by: string; at: string }[];
}

const ReviseInput = z.object({
  action: z.enum(['REPLACED', 'CORRECTED']),
  series: z.string().trim().min(1, 'Nhập ký hiệu hóa đơn').max(20),
  no: z.string().trim().regex(/^[0-9]{1,8}$/, 'Số hóa đơn gồm tối đa 8 chữ số'),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày xuất có dạng YYYY-MM-DD'),
  reason: z.string().trim().min(1, 'Ghi lý do').max(300),
  password: z.string().min(1).max(200),
});

const IssueInput = z.object({
  series: z.string().trim().min(1, 'Nhập ký hiệu hóa đơn').max(20),
  no: z.string().trim().regex(/^[0-9]{1,8}$/, 'Số hóa đơn gồm tối đa 8 chữ số'),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày xuất có dạng YYYY-MM-DD'),
  password: z.string().min(1).max(200),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw badRequest('Dữ liệu chưa đúng', r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
  return r.data;
}

function mapDbError(e: any): never {
  if (e?.code === '42501') throw forbidden();
  if (e?.code === 'CR002') throw new ApiError(HttpStatus.CONFLICT, 'ALREADY_HANDLED', 'Giao dịch này đã được xử lý');
  if (e?.code === 'CR003') throw new ApiError(HttpStatus.NOT_FOUND, 'WALLET_NOT_FOUND', 'Không có cửa hàng nào dùng mã nạp này');
  if (e?.code === 'CR004') throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'AMOUNT_TOO_SMALL', 'Số tiền dưới 1.000đ, không đổi được Credit nào. Hãy hoàn tiền hoặc bỏ qua.');
  if (e?.code === '23505') throw new ApiError(HttpStatus.CONFLICT, 'INVOICE_NO_TAKEN', 'Ký hiệu và số hóa đơn này đã dùng cho hóa đơn khác');
  if (e?.code === 'P0002') throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy giao dịch');
  throw e;
}

@Injectable()
export class PlatformService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    @Inject(WALLET_OPTIONS) private readonly walletOpts: WalletOptions,
  ) {}

  /** `open`: cần xem lại, chưa xử lý. `done`: đã xử lý tay. Mới nhất trước, tối đa 100. */
  topups(a: PlatformContext, status: 'open' | 'done'): Promise<PlatformTopup[]> {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const r = await c.query(
        `SELECT t.*, m.name AS merchant_name, u.email AS resolver
         FROM platform_bank_transactions t
         LEFT JOIN merchants m ON m.id = t.merchant_id
         LEFT JOIN users u ON u.id = t.resolved_by
         WHERE t.review IS NOT NULL AND ${status === 'open' ? 't.resolution IS NULL AND t.merchant_id IS NULL' : 't.resolution IS NOT NULL'}
         ORDER BY ${status === 'open' ? 't.received_at' : 't.resolved_at'} DESC LIMIT 100`,
      );
      return r.rows.map((t) => ({
        id: t.id,
        amount: Number(t.amount),
        backfilled: t.backfilled,
        content: t.content,
        accountNumber: t.account_number,
        referenceCode: t.reference_code,
        transactionAt: new Date(t.transaction_at).toISOString(),
        receivedAt: new Date(t.received_at).toISOString(),
        review: t.review,
        resolution: t.resolution,
        merchantName: t.merchant_name,
        resolvedBy: t.resolver,
        resolvedAt: t.resolved_at ? new Date(t.resolved_at).toISOString() : null,
        note: t.resolution_note,
      }));
    });
  }

  /** Tra shop theo mã nạp để người duyệt nhìn tên shop trước khi gán. */
  wallet(a: PlatformContext, code: string): Promise<{ topupCode: string; merchantName: string }> {
    if (!/^NAP[0-9A-F]{10}$/i.test(code.trim())) throw badRequest('Mã nạp có dạng NAP + 10 ký tự');
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const r = await c.query('SELECT w.topup_code, m.name FROM wallets w JOIN merchants m ON m.id = w.merchant_id WHERE w.topup_code = $1', [code.trim().toUpperCase()]);
      if (!r.rows[0]) throw new ApiError(HttpStatus.NOT_FOUND, 'WALLET_NOT_FOUND', 'Không có cửa hàng nào dùng mã nạp này');
      return { topupCode: r.rows[0].topup_code, merchantName: r.rows[0].name };
    });
  }

  async assign(a: PlatformContext, txId: string, body: unknown): Promise<{ merchantName: string; balance: number }> {
    const d = parse(AssignInput, body);
    await this.auth.confirmPassword(a.userId, d.password);
    return this.db
      .withPlatform(a.userId, a.ip, async (c) => {
        const balance = Number((await c.query('SELECT platform_assign_topup($1, $2, $3, $4) AS b', [txId, d.code, d.note, this.walletOpts.vatRate])).rows[0].b);
        const name = (await c.query('SELECT m.name FROM wallets w JOIN merchants m ON m.id = w.merchant_id WHERE w.topup_code = $1', [d.code.toUpperCase()])).rows[0].name;
        return { merchantName: name, balance };
      })
      .catch(mapDbError);
  }

  async close(a: PlatformContext, txId: string, body: unknown): Promise<{ ok: true }> {
    const d = parse(CloseInput, body);
    await this.auth.confirmPassword(a.userId, d.password);
    await this.db.withPlatform(a.userId, a.ip, (c) => c.query('SELECT platform_close_topup($1, $2, $3)', [txId, d.resolution, d.note])).catch(mapDbError);
    return { ok: true };
  }

  /** `pending`: chờ xuất, cũ nhất trước. `issued`: đã xuất, mới nhất trước. Tối đa 200. */
  invoices(a: PlatformContext, status: 'pending' | 'issued'): Promise<PlatformInvoice[]> {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const r = await c.query(
        `SELECT i.*, i.issued_on::text AS issued_on, m.name AS merchant_name, u.email AS issuer, to_jsonb(b) AS profile,
                i.status = 'PENDING' AND i.created_at <= now() - make_interval(hours => ${INVOICE_OVERDUE_HOURS}) AS overdue
         FROM invoices i
         JOIN merchants m ON m.id = i.merchant_id
         LEFT JOIN billing_profiles b ON b.merchant_id = i.merchant_id
         LEFT JOIN users u ON u.id = i.issued_by
         WHERE i.status = $1
         ORDER BY ${status === 'pending' ? 'i.created_at ASC' : 'i.issued_at DESC'} LIMIT 200`,
        [status === 'pending' ? 'PENDING' : 'ISSUED'],
      );
      const rev = await c.query(
        `SELECT r.invoice_id, r.action, r.old_series, r.old_no, r.old_issued_on::text AS old_on, r.reason, u.email, r.created_at
         FROM invoice_revisions r JOIN users u ON u.id = r.created_by WHERE r.invoice_id = ANY ($1) ORDER BY r.created_at`,
        [r.rows.map((x) => x.id)],
      );
      const history = new Map<string, PlatformInvoice['history']>();
      for (const h of rev.rows) {
        const list = history.get(h.invoice_id) ?? [];
        list.push({ action: h.action, series: h.old_series, no: h.old_no, issuedOn: h.old_on, reason: h.reason, by: h.email, at: new Date(h.created_at).toISOString() });
        history.set(h.invoice_id, list);
      }
      return r.rows.map((x) => ({
        ...toInvoice(x),
        merchantName: x.merchant_name,
        buyer: x.status === 'ISSUED' ? (x.buyer ? { buyerType: x.buyer.type, taxCode: x.buyer.taxCode, legalName: x.buyer.name, address: x.buyer.address, email: x.buyer.email } : null) : toProfile(x.profile),
        issuedBy: x.issuer,
        overdue: x.overdue,
        history: history.get(x.id) ?? [],
      }));
    });
  }

  /** Ghi số hóa đơn đã xuất trên phần mềm hóa đơn điện tử. */
  async issue(a: PlatformContext, id: string, body: unknown): Promise<{ ok: true }> {
    const d = parse(IssueInput, body);
    if (Number.isNaN(Date.parse(`${d.issuedOn}T00:00:00Z`))) throw badRequest('Ngày xuất không hợp lệ');
    await this.auth.confirmPassword(a.userId, d.password);
    await this.db
      .withPlatform(a.userId, a.ip, (c) => c.query('SELECT platform_issue_invoice($1, $2, $3, $4)', [id, d.series, d.no, d.issuedOn]))
      .catch((e) => {
        if (e?.code === 'CR002') throw new ApiError(HttpStatus.CONFLICT, 'ALREADY_ISSUED', 'Hóa đơn này đã ghi số');
        if (e?.code === 'P0002') throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy hóa đơn');
        return mapDbError(e);
      });
    return { ok: true };
  }

  /** Số hóa đơn chờ xuất, để hiện trên menu quản trị. */
  invoiceSummary(a: PlatformContext): Promise<{ pending: number; overdue: number }> {
    return this.db.withPlatform(a.userId, a.ip, async (c) => {
      const r = (
        await c.query(
          `SELECT count(*)::int AS pending, count(*) FILTER (WHERE created_at <= now() - make_interval(hours => ${INVOICE_OVERDUE_HOURS}))::int AS overdue
           FROM invoices WHERE status = 'PENDING'`,
        )
      ).rows[0];
      return { pending: r.pending, overdue: r.overdue };
    });
  }

  /** Thay thế (đã xuất hóa đơn thay thế trên phần mềm hóa đơn) hoặc sửa số ghi nhầm. Số cũ vào nhật ký. */
  async revise(a: PlatformContext, id: string, body: unknown): Promise<{ ok: true }> {
    const d = parse(ReviseInput, body);
    if (Number.isNaN(Date.parse(`${d.issuedOn}T00:00:00Z`))) throw badRequest('Ngày xuất không hợp lệ');
    await this.auth.confirmPassword(a.userId, d.password);
    await this.db
      .withPlatform(a.userId, a.ip, (c) => c.query('SELECT platform_revise_invoice($1, $2, $3, $4, $5, $6)', [id, d.action, d.series, d.no, d.issuedOn, d.reason]))
      .catch((e) => {
        if (e?.code === 'CR005') throw new ApiError(HttpStatus.CONFLICT, 'NOT_ISSUED', 'Hóa đơn chưa ghi số; dùng “Ghi số hóa đơn”');
        if (e?.code === 'CR006') throw badRequest('Số mới trùng số hiện tại');
        if (e?.code === 'CR007') throw badRequest('Hóa đơn thay thế không thể có ngày trước hóa đơn bị thay thế');
        if (e?.code === 'P0002') throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Không tìm thấy hóa đơn');
        return mapDbError(e);
      });
    return { ok: true };
  }
}
