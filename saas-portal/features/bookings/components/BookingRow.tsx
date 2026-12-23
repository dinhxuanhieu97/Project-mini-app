'use client';
import { type BookingStatus, type ManageBooking } from '@saas/schema';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { Icon } from '../../../components/ui/IconButton';
import { bookingActions, canReschedule, timing } from '../lib/bookings';
import { RowMenu } from './RowMenu';

interface Props {
  booking: ManageBooking;
  busy: boolean;
  /** Việc chính của lịch (xác nhận, hoàn thành): làm ngay. */
  onMain: (status: BookingStatus) => void;
  /** Việc không sửa lại được (hủy, không đến): hỏi lại trước. */
  onAsk: (status: BookingStatus) => void;
  onMove: () => void;
  /** Câu hỏi lại hoặc form đổi giờ, hiện dưới dòng. */
  children?: ReactNode;
}

/** Một lịch: cột giờ, thông tin khách, rồi việc chính, "Gọi" và "⋯". */
export function BookingRow({ booking: b, busy, onMain, onAsk, onMove, children }: Props) {
  const t = useTranslations('bookings');
  const format = useFormat();
  const when = timing(b);
  const actions = bookingActions(b, t);
  const main = actions.find((a) => !a.confirm);
  const others = [
    ...(canReschedule(b) ? [{ label: t('row.reschedule'), run: onMove }] : []),
    ...actions.filter((a) => a !== main).map((a) => ({ label: a.label, danger: true, run: () => onAsk(a.next) })),
  ];
  return (
    <li className="booking-row">
      <div className="booking-row__time">
        <strong>{format.clock(b.startsAt)}</strong>
        <span>{t('row.minutes', { n: b.durationMin })}</span>
      </div>
      <div className="booking-row__body">
        <p className="booking-row__name">
          {b.customer.name}
          {when === 'past' && <span className="badge badge--overdue">{t('row.overdue')}</span>}
          {when === 'soon' && <span className="badge badge--soon">{t('row.soon')}</span>}
          <span className={`badge badge--${b.status}`}>{t(`status.${b.status}`)}</span>
        </p>
        <p>
          {b.serviceName} · {format.vnd(b.price)}{b.staffName && ` · ${b.staffName}`}
        </p>
        {b.note && <p className="booking-row__meta">{t('row.note', { note: b.note })}</p>}
        <p className="booking-row__meta">
          {b.customer.phone ? `${b.customer.phone} · ` : ''}{t('row.code', { code: b.code })}
          {b.source === 'shop' && ` · ${t('row.byShop')}`}
          {b.rescheduled && ` · ${t('row.moved')}`}
        </p>
      </div>
      <div className="booking-row__actions">
        {main && (
          <button type="button" className="btn booking-row__main" disabled={busy} onClick={() => onMain(main.next)}>
            <Icon icon="check" /> {main.label}
          </button>
        )}
        {b.customer.phone && (
          <a className="btn btn--plain" href={`tel:${b.customer.phone}`} aria-label={t('row.callName', { name: b.customer.name })}>
            <Icon icon="phone" /> {t('row.call')}
          </a>
        )}
        {others.length > 0 && <RowMenu name={b.customer.name} items={others} disabled={busy} />}
      </div>
      {children && <div className="booking-row__extra">{children}</div>}
    </li>
  );
}
