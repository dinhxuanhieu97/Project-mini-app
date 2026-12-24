/** Vé mã giảm giá: trang Ưu đãi của Mini App và ô xem trước khi tạo mã ở Portal dùng chung (S195). */
import type { PublicVoucher } from '@saas/schema';
import { formatVnd } from './data';

type Terms = Pick<PublicVoucher, 'type' | 'value' | 'maxDiscount'>;

/** "Giảm 20%", "Giảm 50.000đ", "Miễn phí giao". */
export const voucherOffer = (v: Terms) => (v.type === 'freeship' ? 'Miễn phí giao' : `Giảm ${v.type === 'percent' ? `${v.value}%` : formatVnd(v.value)}`);

/** "Tối đa 50.000đ · Đơn từ 199.000đ". Không có điều kiện nào thì nói rõ là mọi đơn. */
export function voucherTerms(v: Terms & Pick<PublicVoucher, 'minSubtotal'>): string {
  return [v.maxDiscount ? `Tối đa ${formatVnd(v.maxDiscount)}` : '', v.minSubtotal ? `Đơn từ ${formatVnd(v.minSubtotal)}` : 'Mọi đơn hàng'].filter(Boolean).join(' · ');
}

/** Ngày giờ Việt Nam đọc bằng các hàm UTC. */
const inVn = (ms: number) => new Date(ms + 7 * 3600_000);
const two = (n: number) => String(n).padStart(2, '0');

/** "HSD 31/12"; hết trong hôm nay thì ghi giờ. Kết thúc đúng 0 giờ thì ngày cuối dùng được là hôm trước. */
export function voucherUntil(endsAt: string, now = Date.now()): string {
  const end = Date.parse(endsAt);
  const last = inVn(end - 1);
  const today = inVn(now);
  if (last.toISOString().slice(0, 10) === today.toISOString().slice(0, 10)) {
    const at = inVn(end);
    return `Hết hạn ${two(at.getUTCHours() || 24)}:${two(at.getUTCMinutes())} hôm nay`;
  }
  const day = `${two(last.getUTCDate())}/${two(last.getUTCMonth() + 1)}`;
  return `HSD ${last.getUTCFullYear() === today.getUTCFullYear() ? day : `${day}/${last.getUTCFullYear()}`}`;
}

const amountClass = (v: Terms) => (v.type !== 'amount' ? undefined : formatVnd(v.value).length > 8 ? 'blk-voucher__amount blk-voucher__amount--long' : 'blk-voucher__amount');

export function VoucherTicket({ voucher: v, onUse }: { voucher: PublicVoucher; onUse?: (code: string) => void }) {
  return (
    <article className={`blk-voucher blk-voucher--${v.style ?? 'stub'}`}>
      <div className="blk-voucher__card">
      <span className="blk-voucher__kind" aria-hidden="true">
        <span>Mã giảm giá</span>
      </span>
        <p className="blk-voucher__stub">
          {v.type === 'freeship' ? (
            <strong className="blk-voucher__text">Miễn phí giao</strong>
          ) : (
            <>
              Giảm <strong className={amountClass(v)}>{v.type === 'percent' ? `${v.value}%` : formatVnd(v.value)}</strong>
            </>
          )}
        </p>
        <div className="blk-voucher__body">
          <h3 className={v.name ? 'blk-voucher__name' : 'blk-voucher__name blk-voucher__name--auto'}>{v.name || voucherOffer(v)}</h3>
          <p className="blk-voucher__terms">{voucherTerms(v)}</p>
          <p className="blk-voucher__meta">
            Mã <b>{v.code}</b> <span className="blk-voucher__until">{voucherUntil(v.endsAt)}</span>
          </p>
          <button type="button" className="blk-button blk-button--sm" aria-label={`Dùng mã ${v.code}`} onClick={() => onUse?.(v.code)}>
            Dùng ngay
          </button>
        </div>
      </div>
    </article>
  );
}
