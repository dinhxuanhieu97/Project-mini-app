'use client';
import type { BookingSummary, FeedbackSummary, OrderSummary } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { newArrival, onFeedChanged } from '../lib/alerts';
import { api } from '../../../lib/client';

const POLL_MS = 20_000;
export const FEEDBACK_SUMMARY_URL = '/api/proxy/manage/feedback/summary';
export const ORDER_SUMMARY_URL = '/api/proxy/manage/orders/summary';
export const BOOKING_SUMMARY_URL = '/api/proxy/manage/bookings/summary';
export const PAYMENT_SUMMARY_URL = '/api/proxy/manage/payments/summary';
export const BROWSER_NOTIFY_KEY = 'portal.browserNotify';

export interface Arrival {
  tag: string;
  title: string;
  detail: string;
  href: string;
  action: string;
}

/** Hỏi định kỳ khi Portal đang mở: số mục chờ xác nhận, và mục vừa đến. */
function useFeed<T extends { id: string; status: string }>(url: string, merchantId: string | undefined, describe?: (latest: T) => Arrival) {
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
          if (next.arrived && describe) {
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
    // `describe` được giữ cố định bằng useCallback; chỉ đổi khi đổi ngôn ngữ, mà đổi ngôn ngữ là tải lại trang.
  }, [url, merchantId, describe]);

  return { count, arrived, dismiss: () => setArrived(undefined) };
}

export function useNewOrders(merchantId: string | undefined) {
  const t = useTranslations('alerts.arrival');
  const { vnd } = useFormat();
  const describe = useCallback(
    (o: NonNullable<OrderSummary['latest']>): Arrival => ({ tag: o.code, title: t('order'), detail: vnd(o.total), href: '/orders', action: t('viewOrder') }),
    [t, vnd],
  );
  return useFeed(ORDER_SUMMARY_URL, merchantId, describe);
}

export function useNewBookings(merchantId: string | undefined) {
  const t = useTranslations('alerts.arrival');
  const { bookingTime, comma } = useFormat();
  const describe = useCallback(
    (b: NonNullable<BookingSummary['latest']>): Arrival => ({ tag: b.code, title: t('booking'), detail: `${b.serviceName}${comma}${bookingTime(b.startsAt)}`, href: '/bookings', action: t('viewBooking') }),
    [t, bookingTime, comma],
  );
  return useFeed(BOOKING_SUMMARY_URL, merchantId, describe);
}

export function useNewFeedback(merchantId: string | undefined) {
  const t = useTranslations('alerts.arrival');
  const describe = useCallback(
    (f: NonNullable<FeedbackSummary['latest']>): Arrival => ({ tag: f.code, title: t('feedback'), detail: t('waiting'), href: '/feedback', action: t('viewFeedback') }),
    [t],
  );
  return useFeed(FEEDBACK_SUMMARY_URL, merchantId, describe);
}

/** Chỉ đếm số khoản tiền cần kiểm tra; không báo từng khoản. */
export const usePaymentChecks = (merchantId: string | undefined) => useFeed<{ id: string; status: string }>(PAYMENT_SUMMARY_URL, merchantId);

function notify(a: Arrival) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || localStorage.getItem(BROWSER_NOTIFY_KEY) !== '1') return;
  try {
    new Notification(`${a.title} ${a.tag}`, { body: a.detail, tag: a.tag });
  } catch {
    // Một số trình duyệt di động không cho tạo thông báo kiểu này.
  }
}

export function ArrivalBanner({ arrival, onClose }: { arrival: Arrival; onClose: () => void }) {
  const t = useTranslations('alerts.arrival');
  return (
    <div className="arrival" role="status">
      <span>
        {arrival.title} <strong>{arrival.tag}</strong> · {arrival.detail}
      </span>
      <Link href={arrival.href} onClick={onClose}>
        {arrival.action}
      </Link>
      <button type="button" className="btn btn--link" onClick={onClose}>
        {t('close')}
      </button>
    </div>
  );
}
