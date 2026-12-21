'use client';
import { BOOKING_STATUS_LABELS, type BookingStatus, type ManageBooking } from '@saas/schema';
import type { ReactNode } from 'react';
import { Icon } from '../../../components/ui/IconButton';
import { bookingActions, canReschedule, clockTime, timing } from '../lib/bookings';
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
  const when = timing(b);
  const actions = bookingActions(b);
  const main = actions.find((a) => !a.confirm);
  const others = [
    ...(canReschedule(b) ? [{ label: 'Đổi giờ', run: onMove }] : []),
    ...actions.filter((a) => a !== main).map((a) => ({ label: a.label, danger: true, run: () => onAsk(a.next) })),
  ];
  return (
    <li className="booking-row">
      <div className="booking-row__time">
        <strong>{clockTime(b.startsAt)}</strong>
        <span>{b.durationMin} phút</span>
      </div>
      <div className="booking-row__body">
        <p className="booking-row__name">
          {b.customer.name}
          {when === 'past' && <span className="badge badge--overdue">Quá giờ</span>}
          {when === 'soon' && <span className="badge badge--soon">Sắp đến giờ</span>}
          <span className={`badge badge--${b.status}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
        </p>
        <p>
          {b.serviceName} · {b.price.toLocaleString('vi-VN')}đ{b.staffName && ` · ${b.staffName}`}
        </p>
        {b.note && <p className="booking-row__meta">Ghi chú: {b.note}</p>}
        <p className="booking-row__meta">
          {b.customer.phone ? `${b.customer.phone} · ` : ''}Mã {b.code}
          {b.source === 'shop' && ' · Cửa hàng thêm'}
          {b.rescheduled && ' · Đã đổi giờ'}
        </p>
      </div>
      <div className="booking-row__actions">
        {main && (
          <button type="button" className="btn booking-row__main" disabled={busy} onClick={() => onMain(main.next)}>
            <Icon icon="check" /> {main.label}
          </button>
        )}
        {b.customer.phone && (
          <a className="btn btn--plain" href={`tel:${b.customer.phone}`} aria-label={`Gọi ${b.customer.name}`}>
            <Icon icon="phone" /> Gọi
          </a>
        )}
        {others.length > 0 && <RowMenu name={b.customer.name} items={others} disabled={busy} />}
      </div>
      {children && <div className="booking-row__extra">{children}</div>}
    </li>
  );
}
