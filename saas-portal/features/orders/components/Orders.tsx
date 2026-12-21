'use client';
import { ORDER_STATUS_LABELS, type ManageOrder, type OrderStatus } from '@saas/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/client';
import { ORDER_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import { STATUS_FILTERS, cancelQuestion, emptyOrders, orderActions, paymentBadge } from '../lib/orders';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

interface Page {
  items: ManageOrder[];
  newCount: number;
  nextBefore?: string;
}

const BASE = '/api/proxy/manage/orders';
const REFRESH_MS = 30_000;
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export function Orders() {
  const { shop } = useShop();
  const m = shop.id;
  const [filter, setFilter] = useState<OrderStatus | ''>('');
  const [page, setPage] = useState<Page>();
  const [older, setOlder] = useState<ManageOrder[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>();
  const [confirmId, setConfirmId] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const fetchPage = useCallback(
    (before?: string) => {
      const q = new URLSearchParams({ ...(filter ? { status: filter } : {}), ...(before ? { before } : {}) });
      return api<Page>(`${BASE}${q.size ? `?${q}` : ''}`, { merchantId: m });
    },
    [filter, m],
  );

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const p = await fetchPage();
      // Đổi bộ lọc giữa chừng thì bỏ kết quả cũ.
      if (ticket !== latest.current) return;
      setPage(p);
      setError(undefined);
    } catch (e) {
      if (ticket === latest.current) setError(e);
    }
  }, [fetchPage]);

  useEffect(() => {
    setPage(undefined);
    setOlder([]);
    setOlderCursor(undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const items = [...(page?.items ?? []), ...older.filter((o) => !page?.items.some((p) => p.id === o.id))];
  const cursor = olderCursor === undefined ? page?.nextBefore : olderCursor;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      await load();
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const change = (id: string, status: OrderStatus) =>
    run(async () => {
      setConfirmId(undefined);
      // Hỏi lại số đếm ở menu cả khi lỗi: lỗi thường do đơn đã bị người khác đổi (S348).
      const next = await api<ManageOrder>(`${BASE}/${id}/status`, { method: 'PUT', json: { status }, merchantId: m }).finally(() => feedChanged(ORDER_SUMMARY_URL));
      setOlder((list) => list.map((o) => (o.id === id ? next : o)));
      await load();
    });

  const more = () =>
    run(async () => {
      const p = await fetchPage(cursor!);
      setOlder((list) => [...list, ...p.items]);
      setOlderCursor(p.nextBefore ?? null);
    });

  return (
    <div className="stack">
      <div className="head">
        <h1>Đơn hàng</h1>
        <button type="button" className="btn btn--ghost" onClick={() => void load()}>
          Tải lại
        </button>
      </div>
      {!!page?.newCount && <div className="alert">Có {page.newCount} đơn chờ xác nhận.</div>}
      <div className="tabs">
        {STATUS_FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!page ? (
        !error && <p>Đang tải đơn hàng…</p>
      ) : !items.length ? (
        <div className="card muted">{emptyOrders(filter)}</div>
      ) : (
        <ul className="list">
          {items.map((o) => (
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
                <p>{o.customer.address}</p>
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
                orderActions(o.status).length > 0 && (
                  <div className="actions">
                    {orderActions(o.status).map((a) => (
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
      {cursor && (
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={more}>
          Xem đơn cũ hơn
        </button>
      )}
    </div>
  );
}
