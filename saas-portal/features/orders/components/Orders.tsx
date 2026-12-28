'use client';
import { type ManageOrder, type OrderStatus, type Paged } from '@saas/schema';
import { useCallback, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import type { ListState } from '../../../lib/pagination';
import { usePagedList } from '../../../lib/usePagedList';
import { ORDER_SUMMARY_URL, PAYMENT_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import { STATUS_FILTERS, canReceive, cancelQuestion, emptyOrders, filterLabel, orderActions, orderPlace, paymentBadge } from '../lib/orders';
import { OrderMoney } from './OrderMoney';
import { useShop } from '../../../components/layout/Shell';
import { FilterTabs } from '../../../components/ui/FilterTabs';
import { Pagination } from '../../../components/ui/Pagination';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';
import { Icon } from '../../../components/ui/IconButton';

interface Page extends Paged<ManageOrder> {
  newCount: number;
}

const BASE = '/api/proxy/manage/orders';
const PAYMENTS = '/api/proxy/manage/payments';
const REFRESH_MS = 30_000;

export function Orders() {
  const { shop } = useShop();
  const t = useTranslations('orders');
  const format = useFormat();
  const m = shop.id;
  const [confirm, setConfirm] = useState<{ id: string; kind: 'cancel' | 'receive' }>();
  const [busy, setBusy] = useState(false);

  const fetchPage = useCallback(
    ({ filter, page, size }: ListState<OrderStatus | ''>) =>
      api<Page>(`${BASE}?${new URLSearchParams({ page: String(page), size: String(size), ...(filter ? { status: filter } : {}) })}`, { merchantId: m }),
    [m],
  );
  const list = usePagedList({ filters: STATUS_FILTERS, fetchPage, refreshMs: REFRESH_MS });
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
      setConfirm(undefined);
      // Hỏi lại số đếm ở menu cả khi lỗi: lỗi thường do đơn đã bị người khác đổi (S348).
      await api<ManageOrder>(`${BASE}/${id}/status`, { method: 'PUT', json: { status }, merchantId: m }).finally(() => feedChanged(ORDER_SUMMARY_URL));
      await reload();
    });

  const receive = (o: ManageOrder) =>
    run(async () => {
      setConfirm(undefined);
      await api<ManageOrder>(`${PAYMENTS}/orders/${o.id}/received`, { method: 'POST', json: { amount: o.total - o.paidAmount }, merchantId: m });
      feedChanged(PAYMENT_SUMMARY_URL);
      await reload();
    });

  const undoReceive = (id: string) =>
    run(async () => {
      await api<void>(`${PAYMENTS}/actions/${id}/undo`, { method: 'POST', merchantId: m });
      feedChanged(PAYMENT_SUMMARY_URL);
      await reload();
    });

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
        <button type="button" className="btn btn--ghost btn--icon" onClick={() => void reload()}>
          <Icon icon="reload" />
          {t('reload')}
        </button>
      </div>
      <FilterTabs
        className="list-top"
        ref={list.top}
        label={t('title')}
        tabs={STATUS_FILTERS.map((f) => ({ value: f, label: filterLabel(f, t) }))}
        value={filter}
        onChange={(f) => list.change({ filter: f })}
      />
      {/* Nằm dưới hàng lọc: số đơn về sau hàng lọc, đặt ở trên thì hàng lọc bị đẩy xuống. */}
      {!!page?.newCount && <div className="alert">{t('waiting', { n: page.newCount })}</div>}
      {/* Chưa có đơn nào để xem mà lỗi là lỗi tải: cho thử lại ngay tại chỗ. */}
      {error !== undefined && !page ? (
        <LoadError
          error={error}
          onRetry={() => {
            setError(undefined);
            void reload();
          }}
        />
      ) : (
        <ErrorBox error={error} />
      )}
      {!page ? (
        !error && <Loading label={t('loading')} count={4} size="l" />
      ) : !page.items.length ? (
        <div className="card muted">{emptyOrders(filter, t)}</div>
      ) : (
        <ul className="list list--cols" aria-busy={list.stale}>
          {page.items.map((o) => (
            <li key={o.id} className="card order">
              <div className="order__head order__head--total">
                <div className="order__tags">
                  <strong>{o.code}</strong>
                  <span className={`badge badge--${o.status}`}>{t(`status.${o.status}`)}</span>
                  <span className={`badge badge--pay-${paymentBadge(o, t, format).tone}`}>{paymentBadge(o, t, format).label}</span>
                  <span className="muted">{format.dateTime(o.createdAt)}</span>
                </div>
                <strong>{format.vnd(o.total)}</strong>
              </div>
              <div>
                <p>
                  {o.customer.name} · <a href={`tel:${o.customer.phone}`}>{o.customer.phone}</a>
                </p>
                {o.fulfillment === 'pickup' ? (
                  <p>
                    <span className="badge badge--pickup">{t('pickupBadge')}</span> {orderPlace(o, t)}
                  </p>
                ) : (
                  <p>{o.customer.address}</p>
                )}
                {o.note && <p className="muted">{t('note', { note: o.note })}</p>}
              </div>
              <ul className="order__lines">
                {o.items.map((i, n) => (
                  <li key={`${i.productId}:${n}`}>
                    <span>
                      {i.quantity} × {i.name}
                      {i.variant && ` · ${i.variant}`}
                      {i.unit && ` (${i.unit})`}
                    </span>
                    <span>{format.vnd(i.price * i.quantity)}</span>
                  </li>
                ))}
              </ul>
              <OrderMoney order={o} />
              {o.zaloUnconfirmed && <p className="muted">{t('zaloUnconfirmed')}</p>}
              {o.received && (
                <p className="actions">
                  <span className="muted">{t('received.by', { by: o.received.by, amount: format.vnd(o.received.amount), at: format.dateTime(o.received.at) })}</span>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => undoReceive(o.received!.id)}>
                    {t('received.undo')}
                  </button>
                </p>
              )}
              {confirm?.id === o.id && confirm.kind === 'receive' ? (
                <div className="actions">
                  <span>{t('received.ask', { code: o.code, amount: format.vnd(o.total - o.paidAmount) })}</span>
                  <button type="button" className="btn" disabled={busy} onClick={() => receive(o)}>
                    {t('received.confirm', { amount: format.vnd(o.total - o.paidAmount) })}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirm(undefined)}>
                    {t('received.back')}
                  </button>
                </div>
              ) : confirm?.id === o.id ? (
                <div className="actions">
                  <span>{cancelQuestion(o, t, format)}</span>
                  <button type="button" className="btn btn--danger" disabled={busy} onClick={() => change(o.id, 'cancelled')}>
                    {t('action.cancelled')}
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirm(undefined)}>
                    {t('keep')}
                  </button>
                </div>
              ) : (
                (orderActions(o.status, t, o.fulfillment).length > 0 || canReceive(o)) && (
                  <div className="actions">
                    {orderActions(o.status, t, o.fulfillment).map((a) => (
                      <button
                        key={a.next}
                        type="button"
                        className={a.confirm ? 'btn btn--link' : 'btn'}
                        disabled={busy}
                        onClick={() => (a.confirm ? setConfirm({ id: o.id, kind: 'cancel' }) : change(o.id, a.next))}
                      >
                        {a.label}
                      </button>
                    ))}
                    {canReceive(o) && (
                      <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setConfirm({ id: o.id, kind: 'receive' })}>
                        {t('received.action')}
                      </button>
                    )}
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {page && (
        <Pagination page={page.page} size={page.size} total={page.total} noun="orders" disabled={busy || list.stale} onPage={list.goTo} onSize={(size) => list.change({ size })} />
      )}
    </div>
  );
}
