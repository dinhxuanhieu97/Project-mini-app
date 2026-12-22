'use client';
import { ORDER_STATUS_LABELS, type ManageOrder, type OrderStatus, type Paged } from '@saas/schema';
import { useCallback, useState } from 'react';
import { api } from '../../../lib/client';
import type { ListState } from '../../../lib/pagination';
import { usePagedList } from '../../../lib/usePagedList';
import { ORDER_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import { STATUS_FILTERS, cancelQuestion, emptyOrders, orderActions, orderPlace, paymentBadge } from '../lib/orders';
import { OrderMoney } from './OrderMoney';
import { useShop } from '../../../components/layout/Shell';
import { Pagination } from '../../../components/ui/Pagination';
import { ErrorBox } from '../../../components/ui/ui';

interface Page extends Paged<ManageOrder> {
  newCount: number;
}

const BASE = '/api/proxy/manage/orders';
const REFRESH_MS = 30_000;
const FILTERS = STATUS_FILTERS.map((f) => f.value);
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function Orders() {
  const { shop } = useShop();
  const m = shop.id;
  const [confirmId, setConfirmId] = useState<string>();
  const [busy, setBusy] = useState(false);

  const fetchPage = useCallback(
    ({ filter, page, size }: ListState<OrderStatus | ''>) =>
      api<Page>(`${BASE}?${new URLSearchParams({ page: String(page), size: String(size), ...(filter ? { status: filter } : {}) })}`, { merchantId: m }),
    [m],
  );
  const list = usePagedList({ filters: FILTERS, fetchPage, refreshMs: REFRESH_MS });
  const { filter, data: page, error, setError, reload } = list;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      await reload();
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const change = (id: string, status: OrderStatus) =>
    run(async () => {
      setConfirmId(undefined);
      // Hỏi lại số đếm ở menu cả khi lỗi: lỗi thường do đơn đã bị người khác đổi (S348).
      await api<ManageOrder>(`${BASE}/${id}/status`, { method: 'PUT', json: { status }, merchantId: m }).finally(() => feedChanged(ORDER_SUMMARY_URL));
      await reload();
    });

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Đơn hàng</h1>
        <button type="button" className="btn btn--ghost" onClick={() => void reload()}>
          Tải lại
        </button>
      </div>
      {!!page?.newCount && <div className="alert">Có {page.newCount} đơn chờ xác nhận.</div>}
      <div className="tabs list-top" ref={list.top}>
        {STATUS_FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => list.change({ filter: f.value })}>
            {f.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!page ? (
        !error && <p>Đang tải đơn hàng…</p>
      ) : !page.items.length ? (
        <div className="card muted">{emptyOrders(filter)}</div>
      ) : (
        <ul className="list list--cols" aria-busy={list.stale}>
          {page.items.map((o) => (
            <li key={o.id} className="card order">
              <div className="order__head">
                <strong>{o.code}</strong>
                <span className={`badge badge--${o.status}`}>{ORDER_STATUS_LABELS[o.status]}</span>
                <span className={`badge badge--pay-${paymentBadge(o).tone}`}>{paymentBadge(o).label}</span>
                <span className="muted">{new Date(o.createdAt).toLocaleString('vi-VN')}</span>
                <strong>{vnd(o.total)}</strong>
              </div>
              <div>
                <p>
                  {o.customer.name} · <a href={`tel:${o.customer.phone}`}>{o.customer.phone}</a>
                </p>
                {o.fulfillment === 'pickup' ? (
                  <p>
                    <span className="badge badge--pickup">Khách tới lấy</span> {orderPlace(o)}
                  </p>
                ) : (
                  <p>{o.customer.address}</p>
                )}
                {o.note && <p className="muted">Ghi chú: {o.note}</p>}
              </div>
              <ul className="order__lines">
                {o.items.map((i, n) => (
                  <li key={`${i.productId}:${n}`}>
                    <span>
                      {i.quantity} × {i.name}
                      {i.variant && ` · ${i.variant}`}
                      {i.unit && ` (${i.unit})`}
                    </span>
                    <span>{vnd(i.price * i.quantity)}</span>
                  </li>
                ))}
              </ul>
              <OrderMoney order={o} />
              {confirmId === o.id ? (
                <div className="actions">
                  <span>{cancelQuestion(o)}</span>
                  <button type="button" className="btn btn--danger" disabled={busy} onClick={() => change(o.id, 'cancelled')}>
                    Hủy đơn
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirmId(undefined)}>
                    Giữ đơn
                  </button>
                </div>
              ) : (
                orderActions(o.status, o.fulfillment).length > 0 && (
                  <div className="actions">
                    {orderActions(o.status, o.fulfillment).map((a) => (
                      <button
                        key={a.next}
                        type="button"
                        className={a.confirm ? 'btn btn--link' : 'btn'}
                        disabled={busy}
                        onClick={() => (a.confirm ? setConfirmId(o.id) : change(o.id, a.next))}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {page && (
        <Pagination page={page.page} size={page.size} total={page.total} noun="đơn" disabled={busy || list.stale} onPage={list.goTo} onSize={(size) => list.change({ size })} />
      )}
    </div>
  );
}
