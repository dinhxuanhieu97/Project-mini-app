'use client';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useShop } from '../../../components/layout/Shell';
import { ScanGuide } from '../../../components/ui/ScanGuide';
import { isLocalUrl } from '../lib/qr';

/** Hộp hiện ngay sau khi xuất bản, hoặc mở lại ở Tổng quan (có `version`): mã QR và các bước để mở bản web, nói rõ Zalo chưa mở. */
export function PublishedDialog({ appUrl, version, onClose }: { appUrl: string; version?: number; onClose: () => void }) {
  const { shop } = useShop();
  const t = useTranslations('builder');
  const common = useTranslations('common');
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [feedback, setFeedback] = useState('');

  // Đóng trước khi gỡ khỏi trang thì trình duyệt mới trả con trỏ về nút đã mở hộp.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(appUrl);
      setFeedback(t('publish.copied'));
    } catch {
      setFeedback(t('publish.copyFailed'));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="release-confirm release-confirm--guide"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section className="card stack">
        <ScanGuide name={shop.name} url={appUrl} status={version ? t('publish.using', { version }) : t('publish.done')} titleId={titleId} />
        {isLocalUrl(appUrl) && <p className="muted">{t('phone.local')}</p>}
        <div className="actions">
          <a className="btn" href={appUrl} target="_blank" rel="noreferrer">{t('publish.openWeb')}</a>
          <button type="button" className="btn btn--ghost" onClick={copy}>{t('publish.copy')}</button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>{common('close')}</button>
        </div>
        {feedback && <p role="status">{feedback}</p>}
      </section>
    </dialog>
  );
}
