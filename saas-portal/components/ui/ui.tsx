'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { IconButton } from './IconButton';
import { ApiFail } from '../../lib/client';
import { issueText } from '../../lib/issues';

/** Lỗi khi tải dữ liệu của cả trang: hộp lỗi kèm nút thử lại (mặc định tải lại trang). */
export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useTranslations('common');
  return (
    <div className="stack">
      <ErrorBox error={error} />
      <div>
        <button type="button" className="btn btn--ghost" onClick={onRetry ?? (() => window.location.reload())}>
          {t('retry')}
        </button>
      </div>
    </div>
  );
}

export function ErrorBox({ error, labels }: { error: unknown; labels?: Record<string, string> }) {
  const t = useTranslations('errors');
  const box = useRef<HTMLDivElement>(null);
  const e = error instanceof ApiFail ? error : null;
  const message = error instanceof Error ? error.message : t('unknown');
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
            <li key={n}>{issueText(i, t, labels)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Inline result for a completed action. Keep the live region mounted between saves. */
export function StatusNotice({ children, onDismiss }: { children?: ReactNode; onDismiss?: () => void }) {
  const t = useTranslations('common.notice');
  return (
    <div className={children ? 'alert alert--ok status-notice' : 'sr-only'} role="status" aria-live="polite" aria-atomic="true">
      {children && <>
        <span className="status-notice__icon" aria-hidden="true">✓</span>
        <div className="status-notice__message">{children}</div>
        {onDismiss && <IconButton icon="close" tip={t('close')} aria-label={t('closeLabel')} onClick={onDismiss} />}
      </>}
    </div>
  );
}
