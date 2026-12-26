'use client';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { buildNotices, groupNotices, idsOpenedBy, markRead, parseRead, readKey, unreadByHref, type InvoiceReminder, type NoticeHistoryItem, type PlanReminder } from '../lib/notifications';

const POLL_MS = 20_000;

/**
 * Một nguồn sự thật cho thông báo của Portal. Chuông ở thanh trên và số đếm ở menu bên trái cùng đọc kết quả này,
 * nên đánh dấu đã đọc ở đâu thì cả hai giảm ngay, không cần tải lại trang.
 * Mở một trang (Đơn hàng, Lịch hẹn, Phản ánh...) thì các thông báo trỏ tới trang đó thành đã đọc.
 */
export function useNotices(merchantId: string | undefined, userId: string | undefined, plan?: PlanReminder | null, invoices?: InvoiceReminder) {
  const path = usePathname();
  const t = useTranslations('alerts');
  const orders = useTranslations('orders');
  const bookings = useTranslations('bookings');
  const [history, setHistory] = useState<NoticeHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [read, setRead] = useState<string[]>([]);
  const storageKey = merchantId && userId ? readKey(userId, merchantId) : undefined;

  useEffect(() => {
    setRead([]);
    if (!storageKey) return;
    try {
      setRead(parseRead(localStorage.getItem(storageKey)));
    } catch {
      // Vẫn có thể đánh dấu đã đọc trong tab hiện tại.
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setRead(parseRead(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  useEffect(() => {
    setHistory(null);
    setFailed(false);
  }, [merchantId]);

  useEffect(() => {
    if (!merchantId) return;
    let cancelled = false;
    let pending = false;
    const load = async () => {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        const result = await api<{ items: NoticeHistoryItem[] }>('/api/proxy/manage/alerts/history', { merchantId });
        if (!cancelled) {
          setHistory(result.items);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        pending = false;
      }
    };
    void load();
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [merchantId, path, refresh]);

  const items = buildNotices(history ?? [], { alerts: t, orders, bookings }, plan, invoices);
  const { fresh, seen } = groupNotices(items, read);

  const latest = useRef({ items, fresh, read });
  latest.current = { items, fresh, read };
  const save = useCallback(
    (ids: string[]) => {
      if (!storageKey || !ids.length) return;
      const { items: now, read: known } = latest.current;
      let next = markRead(now, known, ids);
      try {
        next = markRead(now, [...parseRead(localStorage.getItem(storageKey)), ...known], ids);
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Trình duyệt có thể chặn lưu trữ.
      }
      setRead(next);
    },
    [storageKey],
  );

  // Mỗi lần vào một trang chỉ đánh dấu một lần, bằng danh sách đang có. Mục đến sau khi đang ở trang đó vẫn là chưa đọc.
  const openedPath = useRef<string>(undefined);
  const loaded = history !== null;
  useEffect(() => {
    if (!loaded || openedPath.current === `${storageKey}:${path}`) return;
    openedPath.current = `${storageKey}:${path}`;
    save(idsOpenedBy(path, latest.current.fresh));
  }, [loaded, path, storageKey, save]);

  return {
    items,
    fresh,
    seen,
    loaded,
    failed,
    unread: fresh.length,
    unreadByHref: unreadByHref(fresh),
    markRead: save,
    readAll: () => save(items.map((item) => item.id)),
    reload: () => setRefresh((value) => value + 1),
    retry: () => {
      setFailed(false);
      setRefresh((value) => value + 1);
    },
  };
}

export type Notices = ReturnType<typeof useNotices>;
