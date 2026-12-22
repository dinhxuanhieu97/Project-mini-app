import { Injectable } from '@nestjs/common';
import {
  CUSTOMER_HISTORY_LIMIT, CUSTOMER_LAPSED_DAYS, CUSTOMER_NEW_DAYS, CUSTOMER_REGULAR_VISITS, CustomerSort, CustomerTab, CustomerUpdate, SortDir,
  type CustomerDetail, type CustomerOverview, type CustomerPage, type CustomerRevenueMonth, type CustomerSummary,
} from '@saas/schema';
import { z } from 'zod';
import { bookingsOfCustomer } from '../bookings/bookings.service';
import { badRequest, notFound } from '../common/errors';
import { fold } from '../content/product-csv';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { DbService } from '../db/db.service';
import { ordersOfCustomer } from '../orders/orders.service';
import { formatCustomers } from './customer-csv';

const MISSING = 'Không tìm thấy khách hàng';

const ListQuery = z.object({ q: z.string().trim().max(80, 'Từ tìm kiếm quá dài').optional(), tab: CustomerTab.default('all'), sort: CustomerSort.default('recent'), dir: SortDir.default('desc') });
/** Tiền khách mua ở một đơn: tiền hàng sau giảm giá, không gồm phí giao (BR-080). */
const ORDER_SPENT = 'subtotal - discount';

/**
 * Khách kèm số liệu tính thẳng từ đơn và lịch.
 * Lần gần nhất: đơn tính lúc đặt; lịch đã tới giờ tính giờ hẹn, chưa tới tính lúc đặt. Bỏ đơn, lịch đã hủy và khách không đến.
 */
const STATS = `
  SELECT c.id, c.name, c.phone, c.note, c.tags, c.created_at,
         coalesce(o.done, 0)::int AS orders_done, coalesce(b.done, 0)::int AS bookings_done,
         coalesce(o.spent, 0) + coalesce(b.spent, 0) AS spent, greatest(o.last_at, b.last_at) AS last_at, coalesce(b.upcoming, false) AS upcoming
  FROM customers c
  LEFT JOIN (
    SELECT customer_id, count(*) FILTER (WHERE status = 'done') AS done, sum(${ORDER_SPENT}) FILTER (WHERE status = 'done') AS spent,
           max(created_at) FILTER (WHERE status <> 'cancelled') AS last_at
    FROM orders WHERE customer_id IS NOT NULL GROUP BY customer_id
  ) o ON o.customer_id = c.id
  LEFT JOIN (
    SELECT customer_id, count(*) FILTER (WHERE status = 'done') AS done, sum(price) FILTER (WHERE status = 'done') AS spent,
           max(CASE WHEN starts_at <= now() THEN starts_at ELSE created_at END) FILTER (WHERE status IN ('new', 'confirmed', 'done')) AS last_at,
           bool_or(status IN ('new', 'confirmed') AND starts_at > now()) AS upcoming
    FROM bookings WHERE customer_id IS NOT NULL GROUP BY customer_id
  ) b ON b.customer_id = c.id`;

const TAB_SQL: Record<CustomerTab, string> = {
  all: 'true',
  new: `created_at >= now() - interval '${CUSTOMER_NEW_DAYS} days'`,
  regular: `orders_done + bookings_done >= ${CUSTOMER_REGULAR_VISITS}`,
  lapsed: `(last_at < now() - interval '${CUSTOMER_LAPSED_DAYS} days' AND NOT upcoming)`,
};

const OVERVIEW_MONTHS = 6;
const CALL_BACK_SIZE = 5;
const VN_TZ = 'Asia/Ho_Chi_Minh';

/** Khách chưa có lần nào luôn đứng cuối, dù sắp chiều nào. */
const SORT_SQL: Record<CustomerSort, (dir: SortDir) => string> = {
  recent: (dir) => `coalesce((extract(epoch FROM last_at) * 1000000)::bigint, ${dir === 'desc' ? -1 : 99999999999999999n})`,
  spent: () => 'spent::bigint',
  visits: () => '(orders_done + bookings_done)::bigint',
};

/** $1: mẫu tìm chữ (tên, nhãn); $2: mẫu tìm số điện thoại. Cả hai trống là không tìm. */
const found = (sort: CustomerSort, dir: SortDir) => `
  WITH found AS (
    SELECT *, ${SORT_SQL[sort](dir)} AS sort_key FROM (${STATS}) s
    WHERE $1::text IS NULL OR fold_vi(name) LIKE $1 OR phone LIKE $2::text OR EXISTS (SELECT 1 FROM unnest(tags) t WHERE fold_vi(t) LIKE $1)
  )`;

interface Row {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  tags: string[];
  created_at: Date;
  orders_done: number;
  bookings_done: number;
  spent: string;
  last_at: Date | null;
}

const summary = (r: Row): CustomerSummary => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  tags: r.tags,
  orderCount: r.orders_done,
  bookingCount: r.bookings_done,
  spent: Number(r.spent),
  lastAt: r.last_at?.toISOString() ?? null,
});

const full = (r: Row) => ({ ...summary(r), note: r.note ?? '', createdAt: r.created_at.toISOString() });

/** "+84 901", "0901.234" → chuỗi số để so với số đã lưu (0xxxxxxxxx). Không phải số thì trả null. */
function phoneDigits(q: string): string | null {
  const s = q.replace(/[\s.()-]/g, '');
  if (!/^\+?\d{2,}$/.test(s)) return null;
  return s.replace(/^\+84/, '0').replace(/^84(?=\d{9}$)/, '0').replace(/^\+/, '');
}

function parseFilter(query: unknown) {
  const r = ListQuery.safeParse(query);
  if (!r.success) throw badRequest('Bộ lọc khách hàng không hợp lệ');
  const { q, tab, sort, dir } = r.data;
  const digits = q ? phoneDigits(q) : null;
  const text = q ? `%${fold(q).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%` : null;
  return { tab, from: found(sort, dir), order: `ORDER BY sort_key ${dir}, id ${dir}`, args: [text, digits ? `%${digits}%` : null] };
}

@Injectable()
export class CustomersService {
  constructor(private readonly db: DbService) {}

  list(merchantId: string, query: unknown): Promise<CustomerPage> {
    const { tab, from, order, args } = parseFilter(query);
    const wanted = readPaging(query);
    return this.db.withMerchant(merchantId, async (c) => {
      const counts = (
        await c.query<CustomerPage['counts']>(
          `${from} SELECT ${CustomerTab.options.map((t) => `count(*) FILTER (WHERE ${TAB_SQL[t]})::int AS "${t}"`).join(', ')} FROM found`,
          args,
        )
      ).rows[0]!;
      const at = pageAt(wanted, counts[tab]);
      const { rows } = await c.query<Row>(`${from} SELECT * FROM found WHERE ${TAB_SQL[tab]} ${order} LIMIT $3 OFFSET $4`, [...args, ...limitOffset(at)]);
      return { items: rows.map(summary), counts, ...at };
    });
  }

  /** Cả danh sách theo mục và từ đang tìm, cùng thứ tự trên màn. */
  export(merchantId: string, query: unknown): Promise<string> {
    const { tab, from, order, args } = parseFilter(query);
    return this.db.withMerchant(merchantId, async (c) => {
      const { rows } = await c.query<Row>(`${from} SELECT * FROM found WHERE ${TAB_SQL[tab]} ${order}`, args);
      return formatCustomers(rows.map(full));
    });
  }

  /** Số liệu cả cửa hàng. Tiền ghi vào ngày đặt đơn hoặc ngày hẹn; khách mới là khách đặt lần đầu ngay trong tháng đó. */
  overview(merchantId: string): Promise<CustomerOverview> {
    const month = (at: string) => `date_trunc('month', ${at} AT TIME ZONE '${VN_TZ}')`;
    const paid = `
      WITH paid AS (
        SELECT customer_id, created_at AS at, ${ORDER_SPENT} AS amount FROM orders WHERE status = 'done' AND customer_id IS NOT NULL
        UNION ALL
        SELECT customer_id, starts_at, price FROM bookings WHERE status = 'done' AND customer_id IS NOT NULL
      )`;
    return this.db.withMerchant(merchantId, async (c) => {
      const months = await c.query<{ month: string; from_new: string; from_returning: string }>(
        `${paid}
         SELECT to_char(m, 'YYYY-MM') AS month, coalesce(sum(p.amount) FILTER (WHERE p.first), 0) AS from_new, coalesce(sum(p.amount) FILTER (WHERE NOT p.first), 0) AS from_returning
         FROM generate_series(${month('now()')} - interval '${OVERVIEW_MONTHS - 1} months', ${month('now()')}, interval '1 month') m
         LEFT JOIN (
           SELECT ${month('paid.at')} AS month, ${month('paid.at')} <= ${month('k.created_at')} AS first, amount FROM paid JOIN customers k ON k.id = paid.customer_id
         ) p ON p.month = m
         GROUP BY m ORDER BY m`,
      );
      const recent = await c.query<{ last30: string; previous30: string }>(
        `${paid}
         SELECT coalesce(sum(amount) FILTER (WHERE at > now() - interval '30 days' AND at <= now()), 0) AS last30,
                coalesce(sum(amount) FILTER (WHERE at > now() - interval '60 days' AND at <= now() - interval '30 days'), 0) AS previous30
         FROM paid`,
      );
      const callBack = await c.query<Row>(`SELECT * FROM (${STATS}) s WHERE ${TAB_SQL.lapsed} AND phone IS NOT NULL AND spent > 0 ORDER BY spent DESC, id LIMIT ${CALL_BACK_SIZE}`);
      return {
        months: months.rows.map((r): CustomerRevenueMonth => ({ month: r.month, fromNew: Number(r.from_new), fromReturning: Number(r.from_returning) })),
        last30: Number(recent.rows[0]!.last30),
        previous30: Number(recent.rows[0]!.previous30),
        callBack: callBack.rows.map(summary),
      };
    });
  }

  detail(merchantId: string, id: string): Promise<CustomerDetail> {
    return this.db.withMerchant(merchantId, async (c) => {
      const row = (await c.query<Row>(`${STATS} WHERE c.id = $1`, [id])).rows[0];
      if (!row) throw notFound(MISSING);
      const total = (
        await c.query<{ orders: number; bookings: number }>(
          `SELECT (SELECT count(*) FROM orders WHERE customer_id = $1)::int AS orders, (SELECT count(*) FROM bookings WHERE customer_id = $1)::int AS bookings`,
          [id],
        )
      ).rows[0]!;
      return {
        ...full(row),
        orders: await ordersOfCustomer(c, id, CUSTOMER_HISTORY_LIMIT),
        orderTotal: total.orders,
        bookings: await bookingsOfCustomer(c, id, CUSTOMER_HISTORY_LIMIT),
        bookingTotal: total.bookings,
      };
    });
  }

  update(merchantId: string, id: string, body: unknown): Promise<{ note: string; tags: string[] }> {
    const r = CustomerUpdate.safeParse(body);
    if (!r.success) {
      throw badRequest('Thông tin khách hàng chưa đúng', r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
    }
    const { note, tags } = r.data;
    return this.db.withMerchant(merchantId, async (c) => {
      const { rows } = await c.query<{ note: string | null; tags: string[] }>(
        `UPDATE customers SET note = CASE WHEN $2 THEN $3 ELSE note END, tags = coalesce($4::text[], tags) WHERE id = $1 RETURNING note, tags`,
        [id, note !== undefined, note || null, tags ?? null],
      );
      if (!rows[0]) throw notFound(MISSING);
      return { note: rows[0].note ?? '', tags: rows[0].tags };
    });
  }
}
