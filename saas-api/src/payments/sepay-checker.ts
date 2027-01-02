import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { GATEWAY_OPTIONS } from '../tokens';
import { WalletService } from '../wallet/wallet.service';
import type { GatewayOptions } from './gateways.service';
import { PaymentsService } from './payments.service';
import type { BankTransfer } from './sepay';
import { SepayAccess } from './sepay-access';
import type { Failure } from './sepay-api';

const minute = 60000;
const hour = 60 * minute;
type Job = {
  token_enc: string; connected_at: Date; checked_until: Date | null;
  resume: { from: number; to: number; page: number } | null;
};

@Injectable()
export class SepayChecker implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(private readonly db: DbService, private readonly access: SepayAccess,
    private readonly payments: PaymentsService, private readonly wallet: WalletService,
    @Inject(GATEWAY_OPTIONS) private readonly opts: GatewayOptions) {}

  onApplicationBootstrap() {
    const interval = this.opts.sepayIntervalMs;
    if (interval && interval > 0) this.timer = setInterval(() => this.run(), interval).unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  run() {
    return this.running ??= this.scan().catch(() => Logger.error('Lỗi quét SePay')).finally(() => { this.running = undefined; });
  }

  private async scan() {
    const { api } = this.access;
    const due = await this.db.pool.query('SELECT due_sepay_merchants($1) AS id', [api.now()]);
    for (const id of [undefined, ...due.rows.map(r => r.id as string)]) {
      const now = api.now();
      if (+now < api.blockedUntil) break;
      try {
        const job = await this.db.withContext({ merchantId: id }, async c => (await c.query<Job>(id
          ? `UPDATE sepay_api SET next_run_at=$1::timestamptz+interval '15 minutes'
             WHERE merchant_id IN (SELECT merchant_id FROM sepay_api WHERE next_run_at<=$1 FOR UPDATE SKIP LOCKED) RETURNING *`
          : 'SELECT * FROM claim_platform_sepay($1)', [now])).rows[0]);
        if (job && await this.process(id, job, now) === 'RATE_LIMITED') break;
      } catch {
        Logger.error('Lỗi xử lý giao dịch SePay');
      }
    }
  }

  private async process(id: string | undefined, job: Job, now: Date) {
    const { api, box } = this.access;
    let until = job.checked_until;
    let resume = job.resume;
    const finish = async (error: Failure | 'ACCOUNT_MISSING' | null, rows: BankTransfer[] = []) => {
      const at = api.now();
      const next = new Date(Math.max(+at + (error === 'BAD_TOKEN' || error === 'IP_BLOCKED' ? 6 * hour : 15 * minute), api.blockedUntil));
      const args = [job.token_enc, at, until, error, resume, next];
      await this.db.withContext({ merchantId: id }, async c => {
        if (id) {
          const saved = await c.query(`UPDATE sepay_api SET checked_until=$3,resume=$5,next_run_at=$6,
            last_ok_at=CASE WHEN $4::text IS NULL THEN $2::timestamptz ELSE last_ok_at END,
            last_error=$4,last_error_at=CASE WHEN $4 IS NOT NULL THEN $2::timestamptz END WHERE token_enc=$1`, args);
          if (saved.rowCount && rows.length) await this.payments.backfill(c, id, rows);
        } else {
          if (rows.length) await this.wallet.backfill(c, token, rows);
          await c.query('SELECT finish_platform_sepay($1,$2,$3,$4,$5,$6)', args);
        }
      });
      return error;
    };

    let token: string;
    try { token = box.open(job.token_enc); } catch { return finish('BAD_TOKEN'); }
    const floor = Math.max(+job.connected_at, +now - 7 * 24 * hour);
    if (resume && resume.from < floor) resume = null;
    const from = new Date(resume?.from ?? Math.max(floor, Number(until) - 6 * hour));
    const to = new Date(resume?.to ?? +now - 10 * minute);
    if (from > to) return;

    const number = await this.db.withContext({ merchantId: id }, async c => id
      ? (await c.query('SELECT account_number FROM payment_accounts')).rows[0]?.account_number
      : (await this.wallet.receivingAccount(c))?.accountNumber);
    if (!number) return finish('ACCOUNT_MISSING');
    const error = await this.access.check(token, number);
    if (error) return finish(error);

    // Giữ nguyên cửa sổ khi nối trang, kể cả khi hơn 2.000 dòng cùng giây.
    const rows: BankTransfer[] = [];
    let page = resume?.page ?? 1;
    for (let n = 0; n < 20; n++, page++) {
      const result = await api.transactions(token, from, to, page);
      if (result.kind !== 'ok') return finish(result.kind, rows);
      rows.push(...result.rows.filter(t => t.transactionAt >= from && t.transactionAt <= to));
      const last = rows.at(-1)?.transactionAt;
      if (last && (!until || last > until)) until = last;
      resume = result.more ? { from: +from, to: +to, page: page + 1 } : null;
      if (!resume) { until = to; break; }
    }
    return finish(null, rows);
  }
}
