import type { ManageOrder } from '@saas/schema';
import { orderMoney } from '../lib/orders';

/** Tiền hàng, giảm giá, phí giao dưới danh sách món. Đơn không có khoản nào thì không hiện gì. */
export function OrderMoney({ order }: { order: ManageOrder }) {
  const rows = orderMoney(order);
  if (!rows.length) return null;
  return (
    <ul className="order__lines">
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.label}</span>
          <span>{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
