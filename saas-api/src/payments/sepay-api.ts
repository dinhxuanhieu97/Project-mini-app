import { Logger } from '@nestjs/common';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import { amountSchema, parseVnDateTime, type BankTransfer } from './sepay';

const BASE = 'https://userapi.sepay.vn';
export const vnTime = (at: Date) => new Date(+at + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
const account = z.object({ account_number: z.string().regex(/^[0-9A-Za-z]{4,30}$/) });
// PostgreSQL không nhận ký tự NUL trong text.
const field = (max: number) => z.string().max(max).refine(s => !s.includes('\0'));
const transaction = account.extend({
  id: z.uuid(), transaction_date: z.string().transform(parseVnDateTime).pipe(z.date()),
  va: field(100).transform(v => v.trim()).nullish(), transfer_type: z.literal('in'), amount_in: amountSchema.pipe(z.number().positive()),
  transaction_content: field(1000).nullable(), reference_number: field(200).nullish(), code: field(100).nullish(),
}).transform((r): BankTransfer => ({
  providerTxnId: 'api:' + r.id.toLowerCase(), transactionAt: r.transaction_date, accountNumber: r.account_number,
  subAccount: r.va || null, direction: r.transfer_type, amount: r.amount_in, content: r.transaction_content ?? '',
  referenceCode: r.reference_number || null, code: r.code || null,
}));
const envelope = z.object({
  status: z.literal('success').optional(), data: z.array(z.unknown()),
  meta: z.object({ pagination: z.object({ current_page: z.int().positive(), last_page: z.int().nonnegative(), has_more: z.boolean() }) }),
});
export type Failure = 'BAD_TOKEN' | 'IP_BLOCKED' | 'RATE_LIMITED' | 'UNREACHABLE';
type Result<T> = { kind: 'ok'; rows: T[]; more: boolean } | { kind: Failure };

// Chung cho cả thử khóa và tác vụ nền. Xếp hàng cả lúc đọc phản hồi để thấy 429 trước lần gọi tiếp.
let queue = Promise.resolve();
let next = 0;
export class SepayApi {
  blockedUntil = 0;
  constructor(private readonly send: typeof fetch = fetch, readonly now = () => new Date()) {}

  accounts(token: string, page: number) {
    return this.get(token, 'bank-accounts', page, account);
  }

  transactions(token: string, from: Date, to: Date, page: number) {
    return this.get(token, 'transactions', page, transaction, {
      transaction_date_from: vnTime(from), transaction_date_to: vnTime(to), transfer_type: 'in', transaction_date_sort: 'asc',
    });
  }

  private get<T>(token: string, path: string, page: number, schema: z.ZodType<T>, params = {}): Promise<Result<T>> {
    const request = queue.then(async (): Promise<Result<T>> => {
      if (+this.now() < this.blockedUntil) return { kind: 'RATE_LIMITED' };
      while (next > performance.now()) await wait(Math.ceil(next - performance.now()));
      const base = (process.env.NODE_ENV !== 'production' && process.env.SEPAY_API_URL) || BASE;
      const query = new URLSearchParams({ ...params, page: String(page), per_page: '100' });
      try {
        next = performance.now() + 400;
        const response = await this.send(`${base.replace(/(?:\/v2)?\/?$/, '')}/v2/${path}?${query}`, {
          headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        if (response.status === 401) return { kind: 'BAD_TOKEN' };
        if (response.status === 403) return { kind: 'IP_BLOCKED' };
        if (response.status === 429) {
          const retry = response.headers.get('Retry-After') ?? '60';
          const now = +this.now();
          this.blockedUntil = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry) || now + 60000;
          return { kind: 'RATE_LIMITED' };
        }
        if (!response.ok) return { kind: 'UNREACHABLE' };
        const data = envelope.parse(await response.json());
        if (data.meta.pagination.current_page !== page || (path === 'transactions' && !data.status)) return { kind: 'UNREACHABLE' };
        const rows: T[] = [];
        for (const raw of data.data) {
          const row = schema.safeParse(raw);
          if (row.success) rows.push(row.data);
          else Logger.warn('SePay API: ' + row.error.issues.map(i => i.path[0] ?? 'row').join(', '));
        }
        return { kind: 'ok', rows, more: data.meta.pagination.has_more };
      } catch {
        return { kind: 'UNREACHABLE' };
      }
    });
    queue = request.then(() => {}, () => {});
    return request;
  }
}
