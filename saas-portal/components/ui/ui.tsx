'use client';
import { useEffect, useRef } from 'react';
import { ApiFail } from '../../lib/client';
import { issueText } from '../../lib/issues';

/** Lỗi khi tải dữ liệu của cả trang: hộp lỗi kèm nút thử lại (mặc định tải lại trang). */
export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="stack">
      <ErrorBox error={error} />
      <div>
        <button type="button" className="btn btn--ghost" onClick={onRetry ?? (() => window.location.reload())}>
          Thử lại
        </button>
      </div>
    </div>
  );
}

export function ErrorBox({ error, labels }: { error: unknown; labels?: Record<string, string> }) {
  const box = useRef<HTMLDivElement>(null);
  const e = error instanceof ApiFail ? error : null;
  const message = error instanceof Error ? error.message : 'Có lỗi xảy ra';
  // Khung lỗi có thể nằm ngoài màn hình (nút Lưu ở cuối form dài). Chỉ cuộn khi lỗi mới hiện hoặc đổi nội dung,
  // để trang tự tải lại mà lỗi lặp y nguyên thì không kéo người dùng đi mãi.
  const shown = error ? `${message}${JSON.stringify(e?.issues)}` : '';
  useEffect(() => {
    if (shown) box.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  if (!error) return null;
  return (
    <div ref={box} className="alert alert--error" role="alert">
      {message}
      {!!e?.issues.length && (
        <ul>
          {e.issues.slice(0, 5).map((i, n) => (
            <li key={n}>{issueText(i, labels)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
