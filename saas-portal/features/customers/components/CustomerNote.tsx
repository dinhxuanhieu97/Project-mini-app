'use client';
import { MAX_CUSTOMER_NOTE } from '@saas/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/client';
import { ErrorBox } from '../../../components/ui/ui';

const WAIT_MS = 800;
type State = 'idle' | 'typing' | 'saving' | 'saved' | 'failed';
const STATE_TEXT: Record<State, string> = { idle: '', typing: 'Đang soạn…', saving: 'Đang lưu…', saved: '✓ Đã lưu', failed: 'Chưa lưu được' };

/** Ghi chú tự lưu khi ngừng gõ, khi rời ô và khi rời trang. Lưu hỏng thì giữ nguyên chữ để thử lại. */
export function CustomerNote({ url, merchantId, initial }: { url: string; merchantId: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState<unknown>();
  const wanted = useRef(initial);
  const saved = useRef(initial);
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Mỗi lúc một lần gửi; gõ thêm trong lúc gửi thì gửi tiếp bản mới nhất, nên bản cũ không về sau đè bản mới. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current) return;
    running.current = true;
    try {
      while (wanted.current !== saved.current) {
        const sending = wanted.current;
        setState('saving');
        setError(undefined);
        await api(url, { method: 'PUT', json: { note: sending }, merchantId });
        saved.current = sending;
        setState('saved');
      }
    } catch (e) {
      setError(e);
      setState('failed');
    } finally {
      running.current = false;
    }
  }, [url, merchantId]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (wanted.current === saved.current) return;
      void flush();
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      void flush();
    };
  }, [flush]);

  function change(value: string) {
    setText(value);
    wanted.current = value;
    clearTimeout(timer.current);
    if (value === saved.current && !running.current) {
      setState('idle');
      return;
    }
    setState('typing');
    timer.current = setTimeout(() => void flush(), WAIT_MS);
  }

  return (
    <section className="customer-block">
      <div className="customer-block__head">
        <h2><label htmlFor="customer-note">Ghi chú</label></h2>
        <span role="status" className={`save-status save-status--${state === 'failed' ? 'error' : state === 'saved' ? 'ok' : 'dirty'}`}>{STATE_TEXT[state]}</span>
      </div>
      <textarea
        id="customer-note" rows={3} value={text} maxLength={MAX_CUSTOMER_NOTE} placeholder="Ví dụ: Dị ứng tinh dầu sả, thích làm buổi sáng" aria-describedby="customer-note-hint"
        onChange={(e) => change(e.target.value)} onBlur={() => void flush()}
      />
      <p className="muted customer-block__hint" id="customer-note-hint">Tự lưu khi bạn gõ xong. Chỉ người của cửa hàng đọc được, khách không thấy.</p>
      {error != null && (
        <div className="stack">
          <ErrorBox error={error} />
          <div><button type="button" className="btn btn--ghost" onClick={() => void flush()}>Lưu lại</button></div>
        </div>
      )}
    </section>
  );
}
