'use client';
import { createContext, isValidElement, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'use-intl';
import { IconButton } from './IconButton';
import { ApiFail } from '../../lib/client';
import { issueText } from '../../lib/issues';

/**
 * Thông báo tự tắt sau 7 giây (S587). `signature` đổi là đếm lại: chữ của thông báo thành công, hoặc chính đối tượng lỗi.
 * `keep`: thông báo phải ở lại vì tắt đi là mất việc người dùng còn cần làm.
 */
function useAutoHide(signature: unknown, keep: boolean, onHide?: () => void) {
  const [state, setState] = useState<{ run: number; hidden?: unknown }>({ run: 0 });
  const hide = useRef(onHide);
  hide.current = onHide;
  useEffect(() => {
    setState((s) => ({ run: s.run + 1 }));
    if (!signature || keep) return;
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, hidden: signature }));
      hide.current?.();
    }, 7000);
    return () => clearTimeout(timer);
  }, [signature, keep]);
  const dismiss = () => setState((s) => ({ ...s, hidden: signature }));
  return { gone: !!signature && state.hidden === signature, run: state.run, dismiss };
}

/** Hộp thoại bọc nội dung bằng `InDialog.Provider`: khung nổi ngoài hộp thoại sẽ bị hộp thoại che. */
export const InDialog = createContext(false);

/** Chỗ xếp các khung thông báo nổi ở góc dưới bên phải, dùng chung cả trang (S587). */
function toastRegion() {
  let region = document.getElementById('toasts');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toasts';
    region.className = 'toasts';
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
  }
  return region;
}

/** Chữ bên trong thông báo, để biết nó đã đổi chưa (JSX được tạo lại mỗi lần vẽ). */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return isValidElement<{ children?: ReactNode }>(node) ? textOf(node.props.children) : '';
}

/** Lỗi khi tải dữ liệu của cả trang: hộp lỗi kèm nút thử lại (mặc định tải lại trang). */
export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useTranslations('common');
  return (
    <div className="stack">
      <ErrorBox error={error} keep />
      <div>
        <button type="button" className="btn btn--ghost" onClick={onRetry ?? (() => window.location.reload())}>
          {t('retry')}
        </button>
      </div>
    </div>
  );
}

export function ErrorBox({ error, labels, keep = false }: { error: unknown; labels?: Record<string, string>; keep?: boolean }) {
  const t = useTranslations('errors');
  const box = useRef<HTMLDivElement>(null);
  const c = useTranslations('common.notice');
  const dialog = useContext(InDialog);
  const e = error instanceof ApiFail ? error : null;
  const message = error instanceof Error ? error.message : t('unknown');
  // Khung lỗi có thể nằm ngoài màn hình (nút Lưu ở cuối form dài). Chỉ cuộn khi lỗi mới hiện hoặc đổi nội dung,
  // để trang tự tải lại mà lỗi lặp y nguyên thì không kéo người dùng đi mãi.
  const shown = error ? `${message}${JSON.stringify(e?.issues)}` : '';
  useEffect(() => {
    if (shown) box.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  const { gone, run, dismiss } = useAutoHide(error, keep);
  // Có sẵn vùng nổi trước khi lỗi hiện, để trình đọc màn hình đọc được lỗi đầu tiên.
  useEffect(() => void toastRegion(), []);
  if (!error || gone) return null;
  const float = !keep && !dialog && typeof document !== 'undefined';
  const body = (
    <>
      {message}
      {!!e?.issues.length && (
        <ul>
          {e.issues.slice(0, 5).map((i, n) => (
            <li key={n}>{issueText(i, t, labels)}</li>
          ))}
        </ul>
      )}
    </>
  );
  const box_ = (
    <div ref={box} className={'alert alert--error' + (keep ? '' : ' alert--timed') + (float ? ' status-notice' : '')} role="alert">
      {float ? (
        <>
          <span className="status-notice__icon" aria-hidden="true">!</span>
          <div className="status-notice__message">{body}</div>
          <IconButton icon="close" tip={c('close')} aria-label={c('closeLabel')} onClick={dismiss} />
        </>
      ) : body}
      {!keep && <span key={run} className="notice-bar" aria-hidden="true" />}
    </div>
  );
  return float ? createPortal(box_, toastRegion()) : box_;
}

/** Kết quả của một thao tác: khung nổi ở góc dưới bên phải. Trong hộp thoại, hoặc báo cáo không có nút đóng, thì nằm tại chỗ. */
export function StatusNotice({ children, onDismiss, keep = false }: { children?: ReactNode; onDismiss?: () => void; keep?: boolean }) {
  const t = useTranslations('common.notice');
  const dialog = useContext(InDialog);
  // Nội dung là component không có chữ con (kết quả đơn) thì vẫn đếm theo việc có hay không.
  const { gone, run, dismiss } = useAutoHide(children ? textOf(children) || 'notice' : '', keep, onDismiss);
  useEffect(() => void toastRegion(), []);
  const shown = !!children && !gone;
  const float = shown && !dialog && (!keep || !!onDismiss) && typeof document !== 'undefined';
  const close = float ? () => { dismiss(); onDismiss?.(); } : onDismiss;
  const box = (
    <div className={shown ? 'alert alert--ok alert--timed status-notice' : 'sr-only'} role="status" aria-live="polite" aria-atomic="true">
      {shown && <>
        <span className="status-notice__icon" aria-hidden="true">✓</span>
        <div className="status-notice__message">{children}</div>
        {close && <IconButton icon="close" tip={t('close')} aria-label={t('closeLabel')} onClick={close} />}
        {!keep && <span key={run} className="notice-bar" aria-hidden="true" />}
      </>}
    </div>
  );
  // Giữ một phần tử rỗng tại chỗ để khung bọc (dính, có lề) biết là không có gì để chừa chỗ.
  return float ? <><span className="sr-only" />{createPortal(box, toastRegion())}</> : box;
}
