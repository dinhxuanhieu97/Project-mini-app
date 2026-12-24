import { formatVnd } from '@saas/blocks';
import { moneyLines, type OrderMoney } from '@saas/schema';
import { CART_COPY } from './shop-copy';

/** Các dòng tiền và Tổng cộng, chung cho màn Đặt hàng và chi tiết đơn. `closed`: đơn đã xong hoặc hủy, không nhắc phí chưa tính nữa. */
export function MoneyRows({ money, closed }: { money: OrderMoney; closed?: boolean }) {
  return (
    <div className="rt-money">
      {moneyLines(money)
        .filter((l) => l.amount !== null || !closed)
        .map((l) => (
          <div key={l.key} className="rt-total rt-total--row">
            <span>
              {l.label}
              {l.code ? ` (${l.code})` : ''}
            </span>
            <span>{l.amount === null ? CART_COPY.feeLater : l.key === 'shipping' && l.amount === 0 ? CART_COPY.feeFree : formatVnd(l.amount)}</span>
          </div>
        ))}
      <div className="rt-total rt-money__total">
        <span>{CART_COPY.total}</span>
        <strong>{formatVnd(money.total)}</strong>
      </div>
    </div>
  );
}
