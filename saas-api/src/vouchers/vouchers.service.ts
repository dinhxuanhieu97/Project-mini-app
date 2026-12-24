import { HttpStatus, Injectable } from '@nestjs/common';
import { VOUCHER_FILTERS, VoucherInput, type ManageVoucher } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { ApiError, badRequest, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { fold } from '../content/product-csv';
import { DbService } from '../db/db.service';
import { VOUCHER_SELECT, voucherRow, type VoucherRow } from './rule';

const ListQuery = z.object({ status: z.enum(VOUCHER_FILTERS).optional(), q: z.string().trim().max(60).optional() });

/** Mã đã có đơn dùng thì các ô này giữ nguyên, để khách cầm mã được đúng như lúc nhận. */
const LOCKED = ['code', 'type', 'value', 'maxDiscount', 'minSubtotal', 'startsAt', 'perCustomerLimit', 'listed'] as const;

const codeTaken = () =>
  new ApiError(HttpStatus.CONFLICT, 'VOUCHER_CODE_TAKEN', 'Mã giảm giá này đã có', [{ path: ['code'], message: 'Cửa hàng đã có mã này. Đặt mã khác.' }]);

function parse(body: unknown) {
  const parsed = VoucherInput.safeParse(body);
  if (parsed.success) return parsed.data;
  throw badRequest(
    'Kiểm tra lại thông tin mã giảm giá',
    parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
  );
}

async function uniqueCode<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if ((e as { code?: string })?.code === '23505') throw codeTaken();
    throw e;
  }
}

/** Mã giảm giá của cửa hàng. Khách thấy thay đổi ngay; đơn đã đặt giữ số cũ. */
@Injectable()
export class VouchersService {
  constructor(private readonly db: DbService) {}

  private async one(c: PoolClient, id: string): Promise<VoucherRow> {
    const { rows } = await c.query(`${VOUCHER_SELECT} WHERE v.id = $1`, [id]);
    if (!rows[0]) throw notFound('Không tìm thấy mã giảm giá');
    return voucherRow(rows[0]);
  }

  /** Khóa trước rồi mới đọc: đơn đang dùng mã phải ghi xong thì mới biết mã đã có người dùng. */
  private async lock(c: PoolClient, id: string): Promise<VoucherRow> {
    await c.query('SELECT 1 FROM vouchers WHERE id = $1 FOR UPDATE', [id]);
    return this.one(c, id);
  }

  list(merchantId: string, query: unknown) {
    const q = ListQuery.safeParse(query);
    if (!q.success) throw badRequest('Bộ lọc mã giảm giá không hợp lệ');
    const wanted = readPaging(query);
    const like = q.data.q ? `%${fold(q.data.q).replace(/[\\%_]/g, (ch) => '\\' + ch)}%` : null;
    return this.db.withMerchant(merchantId, async (c) => {
      const from = `FROM (SELECT x.*, CASE WHEN x.status IN ('running', 'upcoming') THEN x.status ELSE 'ended' END AS tab FROM (${VOUCHER_SELECT}) x
        WHERE $1::text IS NULL OR lower(x.code) LIKE $1 OR fold_vi(x.name) LIKE $1) y`;
      const { rows: tabs } = await c.query<{ tab: 'running' | 'upcoming' | 'ended'; n: number }>(`SELECT tab, count(*)::int AS n ${from} GROUP BY tab`, [like]);
      const counts = { all: 0, running: 0, upcoming: 0, ended: 0 };
      for (const { tab, n } of tabs) {
        counts[tab] = n;
        counts.all += n;
      }
      const at = pageAt(wanted, counts[q.data.status ?? 'all']);
      const { rows } = await c.query(`SELECT y.* ${from} WHERE $2::text IS NULL OR y.tab = $2 ORDER BY y.id DESC LIMIT $3 OFFSET $4`, [like, q.data.status ?? null, ...limitOffset(at)]);
      return { items: rows.map(voucherRow) as ManageVoucher[], counts, ...at };
    });
  }

  async create(merchantId: string, body: unknown): Promise<ManageVoucher> {
    const v = parse(body);
    return uniqueCode(() =>
      this.db.withMerchant(merchantId, async (c) => {
        const id = uuidv7();
        await c.query(
          `INSERT INTO vouchers (id, merchant_id, code, name, type, value, max_discount, min_subtotal, starts_at, ends_at, total_limit, per_customer_limit, listed, style)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [id, merchantId, v.code, v.name, v.type, v.value, v.maxDiscount, v.minSubtotal, v.startsAt, v.endsAt, v.totalLimit, v.perCustomerLimit, v.listed, v.style],
        );
        return this.one(c, id);
      }),
    );
  }

  async update(merchantId: string, id: string, body: unknown): Promise<ManageVoucher> {
    const v = parse(body);
    return uniqueCode(() =>
      this.db.withMerchant(merchantId, async (c) => {
        const now = await this.lock(c, id);
        if (now.status === 'stopped') throw new ApiError(HttpStatus.CONFLICT, 'VOUCHER_STOPPED', 'Mã này đã dừng nên không sửa được nữa. Tạo mã mới nếu cần.');
        const next = { ...v, startsAt: new Date(v.startsAt).toISOString() };
        if (now.locked && LOCKED.some((k) => next[k] !== now[k])) {
          throw new ApiError(HttpStatus.CONFLICT, 'VOUCHER_IN_USE', 'Đã có khách dùng mã này nên chỉ sửa được tên, thời gian kết thúc và tổng số lượt. Muốn đổi mức giảm thì dừng mã này rồi tạo mã mới.');
        }
        if (v.totalLimit !== null && v.totalLimit < now.used) {
          throw badRequest('Kiểm tra lại thông tin mã giảm giá', [{ path: ['totalLimit'], message: `Đã có ${now.used} lượt dùng. Nhập số bằng hoặc lớn hơn.` }]);
        }
        await c.query(
          `UPDATE vouchers SET code = $2, name = $3, type = $4, value = $5, max_discount = $6, min_subtotal = $7, starts_at = $8, ends_at = $9,
             total_limit = $10, per_customer_limit = $11, listed = $12, style = $13, updated_at = now() WHERE id = $1`,
          [id, v.code, v.name, v.type, v.value, v.maxDiscount, v.minSubtotal, v.startsAt, v.endsAt, v.totalLimit, v.perCustomerLimit, v.listed, v.style],
        );
        return this.one(c, id);
      }),
    );
  }

  /** Dừng hẳn. Bấm lại lần nữa không đổi gì. */
  stop(merchantId: string, id: string): Promise<ManageVoucher> {
    return this.db.withMerchant(merchantId, async (c) => {
      await this.lock(c, id);
      await c.query('UPDATE vouchers SET stopped_at = now(), updated_at = now() WHERE id = $1 AND stopped_at IS NULL', [id]);
      return this.one(c, id);
    });
  }
}
