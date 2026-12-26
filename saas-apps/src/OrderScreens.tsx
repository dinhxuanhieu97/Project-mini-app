import { formatVnd } from '@saas/blocks';
import { GATEWAY_LABELS, ORDER_STATUS_LABELS, isGateway, paymentStatusLabel, type OrderReceipt } from '@saas/schema';
import { useEffect, useState, type ReactNode } from 'react';
import { MoneyRows } from './MoneyRows';
import { GatewayBox } from './GatewayBox';
import { gatewayDue, loadReceipt } from './order';
import { CART_COPY } from './shop-copy';
import type { OrdersCopy } from './shop-kind';
import { TransferBox } from './TransferBox';
import { ZaloConfirmBox } from './ZaloConfirmBox';

const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

interface ShopRef {
  apiUrl: string;
  merchantId: string;
}

/** `autoPay`: vừa đặt xong thì tự hiện mã hoặc màn xác nhận, và màn chứa đã tự hỏi lại đơn chờ tiền; xem lại đơn cũ thì chờ khách bấm. */
function OrderCard({ order, orderRef, shop, autoPay, onReceipt }: { order: OrderReceipt; orderRef: string; shop: ShopRef; autoPay?: boolean; onReceipt: (order: OrderReceipt) => void }) {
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
      {(order.paymentMethod !== 'cod' || order.paidAmount > 0) && (
        <div className="rt-total rt-total--row">
          <span className={`rt-status rt-status--${order.paymentStatus}`}>{paymentStatusLabel(order.paymentMethod, order.paymentStatus)}</span>
          {order.paymentStatus === 'partial' && (
            <span>
              {CART_COPY.paidSoFar} {formatVnd(order.paidAmount)}
            </span>
          )}
        </div>
      )}
      {order.gatewayBlocked && isGateway(order.paymentMethod) && (
        <p className="rt-notice" role="note">
          {CART_COPY.gatewayBlocked(GATEWAY_LABELS[order.paymentMethod], !!order.transfer)}
        </p>
      )}
      {order.zaloUnconfirmed && <ZaloConfirmBox {...shop} orderRef={orderRef} auto={autoPay} onReceipt={onReceipt} />}
      {order.transfer && <TransferBox transfer={order.transfer} />}
      {gatewayDue(order) > 0 && <GatewayBox {...shop} orderRef={orderRef} order={order} auto={autoPay} onReceipt={autoPay ? undefined : onReceipt} />}
    </section>
  );
}

const POLL_MS = 5_000;

export function OrderPlaced({ apiUrl, merchantId, orderRef, receipt, onOrders, onBrowse }: { apiUrl: string; merchantId: string; orderRef: string; receipt: OrderReceipt; onOrders: () => void; onBrowse: () => void }) {
  const [order, setOrder] = useState(receipt);
  const waiting = !!order.transfer || gatewayDue(order) > 0;

  // Đơn còn chờ tiền thì hỏi lại định kỳ để màn hình tự đổi sang "Đã thanh toán".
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

  const body = order.paymentStatus === 'paid' ? CART_COPY.donePaid : order.zaloUnconfirmed ? CART_COPY.doneConfirm : order.transfer ? CART_COPY.doneBank : gatewayDue(order) > 0 ? CART_COPY.doneGateway : CART_COPY.doneBody;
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
        <OrderCard order={order} orderRef={orderRef} shop={{ apiUrl, merchantId }} autoPay onReceipt={setOrder} />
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
  const [state, setState] = useState<{ orders: { ref: string; order: OrderReceipt }[]; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const key = refs.join(',');

  useEffect(() => {
    let cancelled = false;
    setState(undefined);
    void Promise.all((key ? key.split(',') : []).map(async (ref) => ({ ref, r: await loadReceipt(apiUrl, merchantId, ref) }))).then((results) => {
      if (cancelled) return;
      setState({
        orders: results.flatMap(({ ref, r }) => (r.ok ? [{ ref, order: r.receipt }] : [])),
        failed: results.some(({ r }) => !r.ok && r.reason === 'error'),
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
      {state.orders.some(({ order: o }) => o.transfer || gatewayDue(o) > 0) && (
        <p className="rt-section">
          <button type="button" className="blk-button" onClick={() => setAttempt((n) => n + 1)}>
            {CART_COPY.refresh}
          </button>
        </p>
      )}
      {state.orders.map(({ ref, order }) => (
        <OrderCard
          key={order.code}
          order={order}
          orderRef={ref}
          shop={{ apiUrl, merchantId }}
          onReceipt={(fresh) => setState((s) => s && { ...s, orders: s.orders.map((o) => (o.ref === ref ? { ref, order: fresh } : o)) })}
        />
      ))}
    </div>
  );
}
