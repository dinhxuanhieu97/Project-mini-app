/**
 * Mã giảm giá (S195, BR-029): đọc mã, xét hạn dùng và số lượt. Bớt bao nhiêu tiền tính ở `orders/pricing`.
 * Thứ tự khóa khi đặt đơn: tồn kho, rồi dòng mã, rồi khách. Lượt dùng chỉ được đếm khi đang giữ khóa dòng mã.
 */
import { VOUCHER_CODE, tidyVoucherCode, type PublicVoucher, type VoucherStatus, type VoucherStyle, type VoucherTerms } from '@saas/schema';
import type { PoolClient } from 'pg';
import { shopFeatures } from '../common/features';

/** Tình trạng của mã, dùng chung cho danh sách quản trị, trang Ưu đãi và lúc đặt đơn. `u` là phần đếm lượt. */
export const VOUCHER_STATUS_SQL = `CASE
  WHEN v.stopped_at IS NOT NULL THEN 'stopped'
  WHEN v.ends_at <= now() THEN 'ended'
  WHEN u.used >= v.total_limit THEN 'used_up'
  WHEN v.starts_at > now() THEN 'upcoming'
  ELSE 'running' END`;
export const VOUCHER_FROM = `vouchers v CROSS JOIN LATERAL (
  SELECT count(*) FILTER (WHERE released_at IS NULL)::int AS used, COALESCE(sum(amount) FILTER (WHERE released_at IS NULL), 0)::bigint AS saved, count(*) > 0 AS locked
  FROM voucher_redemptions r WHERE r.voucher_id = v.id) u`;
export const VOUCHER_SELECT = `SELECT v.*, u.used, u.saved, u.locked, ${VOUCHER_STATUS_SQL} AS status FROM ${VOUCHER_FROM}`;

export interface VoucherRow extends VoucherTerms {
  id: string;
  code: string;
  name: string;
  startsAt: string;
  endsAt: string;
  totalLimit: number | null;
  perCustomerLimit: number;
  listed: boolean;
  style: VoucherStyle;
  status: VoucherStatus;
  used: number;
  saved: number;
  locked: boolean;
}

export const voucherRow = (r: any): VoucherRow => ({
  id: r.id,
  code: r.code,
  name: r.name,
  type: r.type,
  value: Number(r.value),
  maxDiscount: r.max_discount === null ? null : Number(r.max_discount),
  minSubtotal: Number(r.min_subtotal),
  startsAt: new Date(r.starts_at).toISOString(),
  endsAt: new Date(r.ends_at).toISOString(),
  totalLimit: r.total_limit,
  perCustomerLimit: r.per_customer_limit,
  listed: r.listed,
  style: r.style,
  status: r.status,
  used: r.used,
  saved: Number(r.saved),
  locked: r.locked,
});

/** Khách không cần lướt quá số này; shop có nhiều hơn thì các mã cũ vẫn dùng được khi gõ tay. */
const SHOWN_VOUCHERS = 50;

/** Mã công khai đang dùng được, mới nhất trước. */
export async function runningVouchers(c: PoolClient): Promise<VoucherRow[]> {
  const { rows } = await c.query(
    `SELECT * FROM (${VOUCHER_SELECT} WHERE v.listed AND v.stopped_at IS NULL AND v.starts_at <= now() AND v.ends_at > now()) x
     WHERE x.status = 'running' ORDER BY x.id DESC LIMIT ${SHOWN_VOUCHERS}`,
  );
  return rows.length && (await shopFeatures(c)).vouchers ? rows.map(voucherRow) : [];
}

/** Cửa hàng có mã nào khách dùng được không, kể cả mã phải tự gõ. Không có thì Mini App không hiện dòng chọn mã. */
export async function anyRunningVoucher(c: PoolClient): Promise<boolean> {
  return !!(await c.query(`SELECT 1 FROM (${VOUCHER_SELECT}) x WHERE x.status = 'running' LIMIT 1`)).rowCount && (await shopFeatures(c)).vouchers;
}

export const publicVoucher = (v: VoucherRow): PublicVoucher => ({
  code: v.code,
  name: v.name,
  type: v.type,
  value: v.value,
  ...(v.maxDiscount !== null ? { maxDiscount: v.maxDiscount } : {}),
  minSubtotal: v.minSubtotal,
  endsAt: v.endsAt,
  style: v.style,
});

export interface VoucherAsk {
  code: string;
  /** Khách này gõ sai quá nhiều lần: chỉ còn nhận mã công khai, không cho biết mã khác có thật hay không. */
  listedOnly: boolean;
}
/** `guess`: tính là một lần đoán sai. */
export interface VoucherRefusal {
  error: string;
  guess: boolean;
}

/** Mã ẩn trả cùng một câu với mã không có, để người dò không biết mã nào là thật. */
const UNKNOWN: VoucherRefusal = { error: 'Không dùng được mã này. Kiểm tra lại mã và điều kiện cửa hàng đã báo.', guess: true };
const BLOCKED: VoucherRefusal = { error: 'Bạn đã nhập sai mã nhiều lần. Thử lại sau ít phút.', guess: false };

const when = (iso: string) => {
  const at = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  return `${at.hour}:${at.minute} ${at.day}/${at.month}/${at.year}`;
};

/** Giỏ chưa hợp với mã (`reason` lấy từ `tryVoucher`), viết thành câu trọn. */
export function refusal(v: VoucherRow, reason: string): VoucherRefusal {
  if (!v.listed) return UNKNOWN;
  const error = reason.startsWith('Mua thêm') ? `${reason} để dùng mã ${v.code}.` : `Mã ${v.code}: ${reason[0]!.toLowerCase()}${reason.slice(1)}.`;
  return { error, guess: false };
}

/** Tìm mã khách gửi lên và xét hạn dùng, số lượt. `hold` khóa dòng mã tới hết transaction, để lượt cuối chỉ về một đơn. */
export async function findVoucher(c: PoolClient, ask: VoucherAsk, hold: boolean): Promise<{ voucher?: VoucherRow; refused?: VoucherRefusal }> {
  // Khách có thể đã lưu mã từ trước: báo như mã hết dùng, giỏ vẫn tính tiền và đặt được.
  if (!(await shopFeatures(c)).vouchers) return { refused: { error: 'Cửa hàng đang tạm ngừng áp dụng mã giảm giá.', guess: false } };
  const missing = { refused: ask.listedOnly ? BLOCKED : UNKNOWN };
  const code = tidyVoucherCode(ask.code);
  if (!VOUCHER_CODE.test(code)) return missing;
  // Khóa và đếm phải là hai lệnh: lệnh đang chờ khóa vẫn đếm theo ảnh chụp từ trước khi đơn kia ghi xong.
  if (hold) await c.query('SELECT 1 FROM vouchers WHERE code = $1 FOR UPDATE', [code]);
  const { rows } = await c.query(`${VOUCHER_SELECT} WHERE v.code = $1`, [code]);
  if (!rows[0]) return missing;
  const v = voucherRow(rows[0]);
  if (v.status === 'running') return v.listed || !ask.listedOnly ? { voucher: v } : missing;
  if (!v.listed) return missing;
  const said = { stopped: 'đã ngừng áp dụng', ended: 'đã hết hạn', used_up: 'vừa hết lượt', upcoming: `dùng được từ ${when(v.startsAt)}` }[v.status];
  return { refused: { error: `Mã ${v.code} ${said}.`, guess: false } };
}

/**
 * Câu báo khi số điện thoại này đã dùng hết lượt. Chỉ gọi lúc đặt đơn, khi đang giữ khóa dòng mã:
 * trả lời ở bước xem trước là cho người lạ dò số nào đã mua hàng.
 */
export async function overCustomerLimit(c: PoolClient, voucher: { id: string; code: string }, phone: string): Promise<string | undefined> {
  const { rows } = await c.query(
    `SELECT 1 FROM vouchers v WHERE v.id = $1 AND v.per_customer_limit <=
       (SELECT count(*) FROM voucher_redemptions r JOIN customers k ON k.id = r.customer_id WHERE r.voucher_id = v.id AND r.released_at IS NULL AND k.phone = $2)`,
    [voucher.id, phone],
  );
  return rows.length ? `Số điện thoại này đã dùng hết lượt của mã ${voucher.code}.` : undefined;
}

/** Ghi một lượt dùng cho đơn vừa tạo, trong cùng transaction. */
export async function redeemVoucher(c: PoolClient, merchantId: string, use: { orderId: string; customerId: string; voucher: { id: string; amount: number } }): Promise<void> {
  await c.query('INSERT INTO voucher_redemptions (order_id, merchant_id, voucher_id, customer_id, amount) VALUES ($1, $2, $3, $4, $5)', [
    use.orderId, merchantId, use.voucher.id, use.customerId, use.voucher.amount,
  ]);
}

/** Đơn bị hủy: trả lượt lại cho mã. */
export async function releaseVoucher(c: PoolClient, orderId: string): Promise<void> {
  await c.query('UPDATE voucher_redemptions SET released_at = now() WHERE order_id = $1 AND released_at IS NULL', [orderId]);
}
