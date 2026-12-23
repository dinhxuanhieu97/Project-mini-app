'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';

export interface ReleaseConfirmProps {
  shopName: string;
  liveVersion?: number;
  targetVersion?: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Máy chủ báo sẽ đưa cửa hàng khác về bản nháp: hiện cảnh báo, bấm lần nữa là đồng ý. */
  warning?: string;
}

export function ReleaseConfirm({
  shopName, liveVersion, targetVersion, busy, onConfirm, onCancel, warning, disabled = false, children,
}: ReleaseConfirmProps & { disabled?: boolean; children?: ReactNode }) {
  const t = useTranslations('builder.publish');
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const summaryId = useId();
  const restore = targetVersion !== undefined;

  useEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="release-confirm"
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}
    >
      <section className="card stack" aria-busy={busy}>
        <h2 id={titleId}>{t(restore ? 'restoreTitle' : 'title')}</h2>
        <div id={summaryId}>
          <p>{t.rich('shop', { shop: shopName, b: (text) => <strong>{text}</strong> })}</p>
          <p><strong>{liveVersion ? t('version', { version: liveVersion }) : t('noVersion')} → {restore ? t('version', { version: targetVersion }) : t('newVersion')}</strong></p>
          <p>{restore ? t('restoreEffect', { version: targetVersion }) : t('effect')}</p>
          {restore && <p>{t('draftKept')}</p>}
        </div>
        {children && <div className="release-confirm__details stack">{children}</div>}
        {warning && <p className="alert alert--error" role="alert">{warning}</p>}
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy} autoFocus>{t('back')}</button>
          <button type="button" className="btn" onClick={onConfirm} disabled={busy || disabled}>
            {t(restore ? (busy ? 'restoring' : warning ? 'restoreAnyway' : 'restore') : (busy ? 'publishing' : warning ? 'anyway' : 'confirm'))}
          </button>
        </div>
      </section>
    </dialog>
  );
}
