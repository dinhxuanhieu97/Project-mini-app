'use client';
import type { BookingSummary, FeedbackSummary, OrderSummary } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { newArrival, onFeedChanged } from '../lib/alerts';
import { bookingTime } from '../../bookings/lib/bookings';
import { api } from '../../../lib/client';

const POLL_MS = 20_000;
export const FEEDBACK_SUMMARY_URL = '/api/proxy/manage/feedback/summary';
export const ORDER_SUMMARY_URL = '/api/proxy/manage/orders/summary';
export const BOOKING_SUMMARY_URL = '/api/proxy/manage/bookings/summary';
export const BROWSER_NOTIFY_KEY = 'portal.browserNotify';

export interface Arrival {
  tag: string;
  title: string;
  detail: string;
  href: string;
  action: string;
}

/** Hỏi định kỳ khi Portal đang mở: số mục chờ xác nhận, và mục vừa đến. */
function useFeed<T extends { id: string; status: string }>(url: string, merchantId: string | undefined, describe: (latest: T) => Arrival) {
  const [count, setCount] = useState(0);
  const [arrived, setArrived] = useState<Arrival>();
  const seen = useRef<string>(undefined);

  useEffect(() => {
    if (!merchantId) return;
    seen.current = undefined;
    setCount(0);
    setArrived(undefined);
    let cancelled = false;
    let asked = 0;
    const poll = () => {
      const turn = ++asked;
      return api<{ newCount: number; latest?: T }>(url, { merchantId }).then(
        (s) => {
          // Câu trả lời của lượt hỏi cũ về sau thì bỏ, không để nó ghi đè số mới.
          if (cancelled || turn !== asked) return;
          const next = newArrival(seen.current, s);
          seen.current = next.seen;
          setCount(s.newCount);
          if (next.arrived) {
            const a = describe(next.arrived);
            setArrived(a);
            notify(a);
          }
        },
        () => undefined,
      );
    };
    void poll();
    const stop = onFeedChanged(url, () => void poll());
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      stop();
    };
    // `describe` là hàm cố định khai ở ngoài component.
  }, [url, merchantId, describe]);

  return { count, arrived, dismiss: () => setArrived(undefined) };
}

const orderArrival = (o: NonNullable<OrderSummary['latest']>): Arrival => ({ tag: o.code, title: 'Đơn mới', detail: `${o.total.toLocaleString('vi-VN')}đ`, href: '/orders', action: 'Xem đơn' });
const bookingArrival = (b: NonNullable<BookingSummary['latest']>): Arrival => ({ tag: b.code, title: 'Lịch hẹn mới', detail: `${b.serviceName}, ${bookingTime(b.startsAt)}`, href: '/bookings', action: 'Xem lịch' });

const feedbackArrival = (f: NonNullable<FeedbackSummary['latest']>): Arrival => ({ tag: f.code, title: 'Phản ánh mới', detail: 'Chờ xử lý', href: '/feedback', action: 'Xem phản ánh' });

export const useNewOrders = (merchantId: string | undefined) => useFeed(ORDER_SUMMARY_URL, merchantId, orderArrival);
export const useNewBookings = (merchantId: string | undefined) => useFeed(BOOKING_SUMMARY_URL, merchantId, bookingArrival);
export const useNewFeedback = (merchantId: string | undefined) => useFeed(FEEDBACK_SUMMARY_URL, merchantId, feedbackArrival);

function notify(a: Arrival) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || localStorage.getItem(BROWSER_NOTIFY_KEY) !== '1') return;
  try {
    new Notification(`${a.title} ${a.tag}`, { body: a.detail, tag: a.tag });
  } catch {
    // Một số trình duyệt di động không cho tạo thông báo kiểu này.
  }
}

export function ArrivalBanner({ arrival, onClose }: { arrival: Arrival; onClose: () => void }) {
  return (
    <div className="arrival" role="status">
      <span>
        {arrival.title} <strong>{arrival.tag}</strong> · {arrival.detail}
      </span>
      <Link href={arrival.href} onClick={onClose}>
        {arrival.action}
      </Link>
      <button type="button" className="btn btn--link" onClick={onClose}>
        Đóng
      </button>
    </div>
  );
}
