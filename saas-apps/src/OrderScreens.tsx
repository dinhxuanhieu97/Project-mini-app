import { formatVnd } from '@saas/blocks';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderReceipt } from '@saas/schema';
import { useEffect, useState, type ReactNode } from 'react';
import { MoneyRows } from './MoneyRows';
import { loadReceipt } from './order';
import { CART_COPY } from './shop-copy';
import type { OrdersCopy } from './shop-kind';
import { TransferBox } from './TransferBox';

const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

function OrderCard({ order }: { order: OrderReceipt }) {
  return (
    <section className="rt-section">
      <div className="rt-total rt-total--row">
        <strong>{order.code}</strong>
        <span className={`rt-status rt-status--${order.status}`}>{ORDER_STATUS_LABELS[order.status]}</span>
      </div>
      <p className="blk-note">{when(order.createdAt)}</p>
      {order.items.map((i, n) => (
        <div key={`${i.productId}:${n}`} className="rt-total rt-total--row">
          <span>
            {i.quantity} × {i.name}
            {i.variant ? ` (${i.variant})` : ''}
          </span>
          <span>{formatVnd(i.price * i.quantity)}</span>
        </div>
      ))}
      <MoneyRows money={order} closed={order.status === 'done' || order.status === 'cancelled'} />
      {order.fulfillment === 'pickup' && (
        <p className="rt-pickup">
          {CART_COPY.pickupAt}
          {order.pickupBranch && (
            <>
              : <b>{order.pickupBranch.name}</b> · {order.pickupBranch.address}
            </>
          )}
        </p>
      )}
      {(order.paymentMethod === 'bank' || order.paidAmount > 0) && (
        <div className="rt-total rt-total--row">
          <span className={`rt-status rt-status--${order.paymentStatus}`}>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</span>
          {order.paymentStatus === 'partial' && (
            <span>
              {CART_COPY.paidSoFar} {formatVnd(order.paidAmount)}
            </span>
          )}
        </div>
      )}
      {order.transfer && <TransferBox transfer={order.transfer} />}
    </section>
  );
}

const POLL_MS = 5_000;

export function OrderPlaced({ apiUrl, merchantId, orderRef, receipt, onOrders, onBrowse }: { apiUrl: string; merchantId: string; orderRef: string; receipt: OrderReceipt; onOrders: () => void; onBrowse: () => void }) {
  const [order, setOrder] = useState(receipt);
  const waiting = !!order.transfer;

  // Đơn còn chờ chuyển khoản thì hỏi lại định kỳ để màn hình tự đổi sang "Đã thanh toán".
  useEffect(() => {
    if (!waiting) return;
    let cancelled = false;
    const timer = setInterval(() => {
      void loadReceipt(apiUrl, merchantId, orderRef).then((r) => !cancelled && r.ok && setOrder(r.receipt));
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [apiUrl, merchantId, orderRef, waiting]);

  const body = order.paymentStatus === 'paid' ? CART_COPY.donePaid : order.transfer ? CART_COPY.doneBank : CART_COPY.doneBody;
  return (
    <>
      <div className="rt-scroll">
        <div className="rt-done" role="status">
          <div className="rt-done__tick" aria-hidden="true">
            ✓
          </div>
          <h2 className="rt-error__title">{CART_COPY.doneTitle}</h2>
          <p className="rt-error__body">{body}</p>
        </div>
        <OrderCard order={order} />
      </div>
      <div className="rt-buybar rt-buybar--split">
        <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={onOrders}>
          {CART_COPY.viewOrders}
        </button>
        <button type="button" className="blk-button blk-button--block" onClick={onBrowse}>
          {CART_COPY.keepShopping}
        </button>
      </div>
    </>
  );
}

export function OrdersScreen({ apiUrl, merchantId, refs, copy, onBrowse, top }: { apiUrl: string; merchantId: string; refs: string[]; copy: OrdersCopy; onBrowse: () => void; top?: ReactNode }) {
  const [state, setState] = useState<{ orders: OrderReceipt[]; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const key = refs.join(',');

  useEffect(() => {
    let cancelled = false;
    setState(undefined);
    void Promise.all((key ? key.split(',') : []).map((ref) => loadReceipt(apiUrl, merchantId, ref))).then((results) => {
      if (cancelled) return;
      setState({
        orders: results.flatMap((r) => (r.ok ? [r.receipt] : [])),
        failed: results.some((r) => !r.ok && r.reason === 'error'),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, key, attempt]);

  if (top && (!state || !state.orders.length)) {
    // Có lịch hẹn thì phần đơn hàng không chiếm cả màn hình.
    return (
      <div className="rt-scroll">
        {top}
        {/* Shop dịch vụ đã có lịch hẹn thì không nhắc "chưa có" bên dưới; chỉ báo khi tải lỗi (S160). */}
        {(copy.browsePage === 'products' || state?.failed) && <p className="rt-section blk-note">{!state ? copy.loading : state.failed ? copy.error : copy.empty}</p>}
      </div>
    );
  }
  if (!state) {
    return (
      <div className="rt-center" role="status">
        <div className="rt-spinner" aria-hidden="true" />
        {copy.loading}
      </div>
    );
  }
  if (!state.orders.length) {
    return (
      <div className="rt-center">
        <p className="rt-error__body">{state.failed ? copy.error : copy.empty}</p>
        <button type="button" className="blk-button" onClick={state.failed ? () => setAttempt((n) => n + 1) : onBrowse}>
          {state.failed ? CART_COPY.retry : copy.browse}
        </button>
      </div>
    );
  }
  return (
    <div className="rt-scroll">
      {top}
      <p className="rt-section blk-note">{state.failed ? CART_COPY.ordersError : CART_COPY.ordersNote}</p>
      {state.orders.some((o) => o.transfer) && (
        <p className="rt-section">
          <button type="button" className="blk-button" onClick={() => setAttempt((n) => n + 1)}>
            {CART_COPY.refresh}
          </button>
        </p>
      )}
      {state.orders.map((o) => (
        <OrderCard key={o.code} order={o} />
      ))}
    </div>
  );
}
