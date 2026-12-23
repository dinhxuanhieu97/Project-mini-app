import { QrCode, formatVnd } from '@saas/blocks';
import { GATEWAY_LABELS, type GatewayPayment, type GatewayProvider, type OrderReceipt } from '@saas/schema';
import { useEffect, useRef, useState } from 'react';
import { gatewayDue, loadReceipt, requestPayment } from './order';
import { CART_COPY, GATEWAY_APPS } from './shop-copy';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Đếm ngược theo số giây máy chủ báo, không theo giờ điện thoại vì giờ đó có thể sai. */
function useSecondsLeft(payment: GatewayPayment | undefined): number {
  const [left, setLeft] = useState(payment?.expiresIn ?? 0);
  useEffect(() => {
    if (!payment) return;
    const end = performance.now() + payment.expiresIn * 1000;
    const tick = () => setLeft(Math.max(0, Math.round((end - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [payment]);
  return payment ? left : 0;
}

const POLL_MS = 5_000;

/**
 * Mã QR trả tiền qua cổng của một đơn còn thiếu tiền. Mã vẽ ngay trong app, không gọi dịch vụ ngoài.
 * `onReceipt`: màn chứa không tự hỏi lại đơn, nên hộp này hỏi trong lúc mã còn hiện.
 */
export function GatewayBox({ apiUrl, merchantId, orderRef, order, auto, onReceipt }: { apiUrl: string; merchantId: string; orderRef: string; order: OrderReceipt; auto?: boolean; onReceipt?: (order: OrderReceipt) => void }) {
  const [made, setMade] = useState<GatewayPayment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const asked = useRef(false);
  const due = gatewayDue(order);
  const provider = order.paymentMethod as GatewayProvider;
  // Đơn vừa nhận thêm tiền thì mã cũ đòi sai số tiền: bỏ, chờ khách tạo mã cho phần còn thiếu.
  // Mã vừa tạo ở đây luôn mới hơn mã đi kèm đơn lúc tải.
  const payment = made?.amount === due ? made : order.gatewayPayment;
  const left = useSecondsLeft(payment);
  const live = payment && left > 0 ? payment : undefined;

  const report = useRef(onReceipt);
  report.current = onReceipt;
  const watching = !!live && !!onReceipt;
  useEffect(() => {
    if (!watching) return;
    let cancelled = false;
    const timer = setInterval(() => {
      void loadReceipt(apiUrl, merchantId, orderRef).then((r) => !cancelled && r.ok && report.current?.(r.receipt));
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [apiUrl, merchantId, orderRef, watching]);

  async function create() {
    asked.current = true;
    setBusy(true);
    setError(undefined);
    const r = await requestPayment(apiUrl, merchantId, orderRef);
    setBusy(false);
    if (r.ok) setMade(r.payment);
    else setError(r.message);
  }

  useEffect(() => {
    if (auto && !asked.current && !order.gatewayPayment) void create();
    // Chỉ tự xin mã một lần khi mở màn; hết hạn hay lỗi thì khách bấm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rt-transfer" aria-busy={busy}>
      <h2>{CART_COPY.gatewayTitle}</h2>
      {live ? (
        <>
          <p className="blk-note">{CART_COPY.gatewayHint(GATEWAY_APPS[provider])}</p>
          <QrCode text={live.qrContent} label={CART_COPY.gatewayQr(GATEWAY_LABELS[provider])} className="rt-transfer__qr" />
          <div className="rt-total rt-total--row">
            <span>{CART_COPY.amount}</span>
            <strong>{formatVnd(live.amount)}</strong>
          </div>
          <p className="blk-note">
            {CART_COPY.gatewayLeft(clock(left))}. {CART_COPY.gatewayWait}
          </p>
        </>
      ) : busy ? (
        <p role="status">{CART_COPY.gatewayCreating}</p>
      ) : (
        <>
          {error ? (
            <p className="rt-warn" role="alert">
              {error}
            </p>
          ) : (
            payment && <p className="blk-note">{CART_COPY.gatewayExpired}</p>
          )}
          <button type="button" className="blk-button" onClick={() => void create()}>
            {error ? CART_COPY.retry : payment ? CART_COPY.gatewayRenew : CART_COPY.gatewayShow}
          </button>
        </>
      )}
    </div>
  );
}
