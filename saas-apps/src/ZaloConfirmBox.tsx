import type { OrderReceipt } from '@saas/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadReceipt, reportZaloOrder, requestZaloCheckout } from './order';
import { CART_COPY } from './shop-copy';
import { openCheckout } from './zmp';

const POLL_MS = 5_000;

/**
 * Khách xác nhận đơn trả khi nhận trên màn của Zalo (ADR-009). Đóng màn đó không mất đơn: bấm nút để mở lại.
 * Hộp này biến mất khi máy chủ nhận được lời xác nhận từ Zalo, không tin kết quả báo trên máy khách.
 */
export function ZaloConfirmBox({ apiUrl, merchantId, orderRef, auto, onReceipt }: { apiUrl: string; merchantId: string; orderRef: string; auto?: boolean; onReceipt: (order: OrderReceipt) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [opened, setOpened] = useState(false);
  const stop = useRef<() => void>(undefined);
  const asked = useRef(false);
  const alive = useRef(true);
  const report = useRef(onReceipt);
  report.current = onReceipt;

  const refresh = useCallback(
    () => loadReceipt(apiUrl, merchantId, orderRef).then((r) => void (alive.current && r.ok && report.current(r.receipt))),
    [apiUrl, merchantId, orderRef],
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop.current?.();
    };
  }, []);

  useEffect(() => {
    if (!opened) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [opened, refresh]);

  async function open() {
    asked.current = true;
    setBusy(true);
    setError(undefined);
    stop.current?.();
    const t = await requestZaloCheckout(apiUrl, merchantId, orderRef);
    const made = t.ok ? await openCheckout(t.ticket, () => void refresh()) : null;
    if (made) {
      stop.current = made.stop;
      void reportZaloOrder(apiUrl, merchantId, orderRef, made.orderId).then(refresh);
    }
    if (!alive.current) return made?.stop();
    setBusy(false);
    if (made) return setOpened(true);
    setError(t.ok ? CART_COPY.confirmFailed : t.message);
    // Đơn có thể vừa được cửa hàng xử lý xong ở nơi khác.
    if (!t.ok) void refresh();
  }

  useEffect(() => {
    if (auto && !asked.current) void open();
    // Chỉ tự mở một lần ngay sau khi đặt; các lần sau khách bấm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rt-transfer" aria-busy={busy}>
      <h2>{CART_COPY.confirmTitle}</h2>
      {error ? (
        <p className="rt-warn" role="alert">
          {error}
        </p>
      ) : (
        <p className="blk-note">{opened ? CART_COPY.confirmWait : CART_COPY.confirmHint}</p>
      )}
      <button type="button" className="blk-button" disabled={busy} onClick={() => void open()}>
        {busy ? CART_COPY.confirmOpening : CART_COPY.confirmAction}
      </button>
    </div>
  );
}
