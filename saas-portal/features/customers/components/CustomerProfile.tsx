'use client';
import { type CustomerDetail, type ManageBooking, type ManageOrder } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { ApiFail, api } from '../../../lib/client';
import { hasSpot, markReturn } from '../../../lib/returnSpot';
import { useShop } from '../../../components/layout/Shell';
import { Icon } from '../../../components/ui/IconButton';
import { LoadError } from '../../../components/ui/ui';
import { OrderMoney } from '../../orders/components/OrderMoney';
import { orderPlace } from '../../orders/lib/orders';
import { daysAgo, historyNote, listQuery, readFilter, showPhone, viDay } from '../lib/customers';
import { CustomerNote } from './CustomerNote';
import { CustomerTags } from './CustomerTags';

/** Đơn mở ra tại chỗ để xem món đã mua: trang Đơn hàng chưa có màn riêng cho từng đơn. */
function OrderLine({ order: o }: { order: ManageOrder }) {
  const t = useTranslations('customers.profile');
  const orders = useTranslations('orders');
  const { vnd } = useFormat();
  return (
    <li>
      <details className="customer-order">
        <summary>
          <span className="customer-row__main">
            <strong>{o.code}</strong>
            <span className={`badge badge--${o.status}`}>{orders(`status.${o.status}`)}</span>
          </span>
          <span className="customer-row__day">{viDay(o.createdAt)}</span>
          <strong className="customer-row__money">{vnd(o.total)}</strong>
          <span className="customer-row__mark"><Icon icon="chevron" /></span>
        </summary>
        <div className="customer-order__body">
          <ul className="order__lines">
            {o.items.map((i, n) => (
              <li key={`${i.productId}:${n}`}>
                <span>{i.quantity} × {i.name}{i.variant && ` · ${i.variant}`}{i.unit && ` (${i.unit})`}</span>
                <span>{vnd(i.price * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <OrderMoney order={o} />
          <p>{orderPlace(o, orders)}</p>
          {o.note && <p>{t('customerNote', { note: o.note })}</p>}
        </div>
      </details>
    </li>
  );
}

function BookingLine({ booking: b }: { booking: ManageBooking }) {
  const t = useTranslations('customers.profile');
  const bookings = useTranslations('bookings');
  const { vnd, clock } = useFormat();
  return (
    <li className="customer-booking">
      <span className="customer-row__main">
        <strong>{b.serviceName}</strong>
        <span className={`badge badge--${b.status}`}>{bookings(`status.${b.status}`)}</span>
      </span>
      <span className="customer-row__day">{clock(b.startsAt)} · {viDay(b.startsAt)}</span>
      <strong className="customer-row__money">{vnd(b.price)}</strong>
      <span className="customer-booking__more">
        {t('bookingCode', { code: b.code })}{b.staffName && ` · ${b.staffName}`}{b.note && ` · ${t('bookingNote', { note: b.note })}`}
      </span>
    </li>
  );
}

export function CustomerProfile({ id }: { id: string }) {
  const { shop, userId } = useShop();
  const t = useTranslations('customers');
  const { vnd } = useFormat();
  const m = shop.id;
  const url = `/api/proxy/manage/customers/${id}`;
  const [customer, setCustomer] = useState<CustomerDetail>();
  const [error, setError] = useState<unknown>();
  const [view, setView] = useState<'orders' | 'bookings'>('orders');
  const [copied, setCopied] = useState<'yes' | 'no'>();
  const [back, setBack] = useState('/customers');
  const [fromList] = useState(() => hasSpot(`${userId}:${m}`));

  useEffect(() => setBack(`/customers${listQuery(readFilter(window.location.search))}`), []);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const c = await api<CustomerDetail>(url, { merchantId: m });
      setCustomer(c);
      setView(c.orderTotal === 0 && c.bookingTotal > 0 ? 'bookings' : 'orders');
    } catch (e) {
      setError(e);
    }
  }, [url, m]);
  useEffect(() => {
    void load();
  }, [load]);

  async function copy(phone: string) {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  }

  const gone = error instanceof ApiFail && (error.status === 404 || error.status === 400);
  const note = customer && (view === 'orders' ? historyNote(customer.orders.length, customer.orderTotal, 'orders', t) : historyNote(customer.bookings.length, customer.bookingTotal, 'bookings', t));

  return (
    <div className="stack stack--wide customer">
      <div>
        <Link href={back} scroll={!fromList} onClick={markReturn} className="btn btn--link customer__back"><Icon icon="back" /> {t('title')}</Link>
      </div>
      {gone ? (
        <div className="card muted" role="alert">{t('profile.gone', { shop: shop.name })}</div>
      ) : error ? (
        <LoadError error={error} onRetry={() => void load()} />
      ) : !customer ? (
        <div className="customers__loading" role="status">
          <span className="sr-only">{t('profile.loading')}</span>
          <span aria-hidden="true" className="customer__skeleton" />
          <span aria-hidden="true" className="customer__skeleton" />
        </div>
      ) : (
        <div className="customer__cols">
          <section className="card customer__card">
            <div className="customer__top">
              <div className="customer__name">
                <h1>{customer.name}</h1>
                <p>{showPhone(customer.phone, t)}</p>
              </div>
              {customer.phone && (
                <div className="actions">
                  <a className="btn" href={`tel:${customer.phone}`}><Icon icon="phone" /> {t('call')}</a>
                  <button type="button" className="btn btn--ghost" onClick={() => void copy(customer.phone!)}>
                    <Icon icon={copied === 'yes' ? 'check' : 'copy'} /> {t(copied === 'yes' ? 'profile.copied' : 'profile.copy')}
                  </button>
                </div>
              )}
            </div>
            <span className={copied === 'no' ? 'field-error' : 'sr-only'} role="status">
              {copied === 'yes' ? t('profile.copiedStatus') : copied === 'no' ? t('profile.copyFailed') : ''}
            </span>
            <dl className="customer__stats">
              <div><dt>{t('profile.orderCount')}</dt><dd>{customer.orderCount}</dd></div>
              <div><dt>{t('profile.bookingCount')}</dt><dd>{customer.bookingCount}</dd></div>
              <div><dt>{t('profile.spent')}</dt><dd>{vnd(customer.spent)}</dd></div>
              <div><dt>{t('profile.last')}</dt><dd title={customer.lastAt ? viDay(customer.lastAt) : undefined}>{daysAgo(customer.lastAt, t)}</dd></div>
            </dl>
            <CustomerTags url={url} merchantId={m} initial={customer.tags} />
            <CustomerNote url={url} merchantId={m} initial={customer.note} />
          </section>
          <section className="card customer__history" aria-label={t('profile.history')}>
            <div className="tabs" role="group" aria-label={t('profile.historyView')}>
              <button type="button" aria-pressed={view === 'orders'} onClick={() => setView('orders')}>{t('profile.orders')} <span className="customers__count">{customer.orderTotal}</span></button>
              <button type="button" aria-pressed={view === 'bookings'} onClick={() => setView('bookings')}>{t('profile.bookings')} <span className="customers__count">{customer.bookingTotal}</span></button>
            </div>
            {view === 'orders' ? (
              customer.orders.length ? <ul className="customer-rows">{customer.orders.map((o) => <OrderLine key={o.id} order={o} />)}</ul> : <p className="muted">{t('profile.noOrders')}</p>
            ) : customer.bookings.length ? (
              <ul className="customer-rows">{customer.bookings.map((b) => <BookingLine key={b.id} booking={b} />)}</ul>
            ) : (
              <p className="muted">{t('profile.noBookings')}</p>
            )}
            {note && <p className="muted">{note}</p>}
          </section>
        </div>
      )}
    </div>
  );
}
