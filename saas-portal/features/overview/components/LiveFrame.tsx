'use client';
import { APP_OPENED } from '@saas/schema';
import { useEffect, useRef, useState } from 'react';

/** Quá thời gian này mà app chưa báo đã mở thì coi như không tải được. */
const OPEN_WAIT_MS = 10_000;

export const openedBy = (event: Pick<MessageEvent, 'source' | 'data'>, frame: Window | null | undefined) =>
  !!frame && event.source === frame && event.data === APP_OPENED;

export function LiveNotice({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  if (!failed) return <div className="live-frame__notice" role="status">Đang tải bản web…</div>;
  return (
    <div className="live-frame__notice" role="alert">
      <strong>Chưa tải được bản web</strong>
      <p>Kiểm tra kết nối mạng rồi bấm Thử lại. Nếu vẫn không được, có thể khách cũng chưa mở được cửa hàng.</p>
      <button type="button" className="btn" onClick={onRetry}>Thử lại</button>
    </div>
  );
}

/**
 * Bản web trong khung điện thoại. Trình duyệt không cho biết trang khác tên miền tải hỏng,
 * nên chờ app tự báo đã mở. App báo muộn (mạng chậm) thì lời báo lỗi tự mất.
 */
export function LiveFrame({ src }: { src: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'open' | 'failed'>('loading');

  useEffect(() => {
    setState('loading');
    const timer = setTimeout(() => setState('failed'), OPEN_WAIT_MS);
    const onMessage = (event: MessageEvent) => {
      if (!openedBy(event, frame.current?.contentWindow)) return;
      clearTimeout(timer);
      setState('open');
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [src, attempt]);

  return (
    <div className="live-frame">
      <iframe key={attempt} ref={frame} src={src} title="Xem trước Mini App" inert={state !== 'open'} />
      {state !== 'open' && <LiveNotice failed={state === 'failed'} onRetry={() => setAttempt((n) => n + 1)} />}
    </div>
  );
}
