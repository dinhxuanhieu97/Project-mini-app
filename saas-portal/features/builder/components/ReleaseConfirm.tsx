'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';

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
  const restore = targetVersion !== undefined;

  return (
    <ConfirmDialog
      title={t(restore ? 'restoreTitle' : 'title')}
      busy={busy}
      onCancel={onCancel}
      summary={
        <>
          <p>{t.rich('shop', { shop: shopName, b: (text) => <strong>{text}</strong> })}</p>
          <p><strong>{liveVersion ? t('version', { version: liveVersion }) : t('noVersion')} → {restore ? t('version', { version: targetVersion }) : t('newVersion')}</strong></p>
          <p>{restore ? t('restoreEffect', { version: targetVersion }) : t('effect')}</p>
          {restore && <p>{t('draftKept')}</p>}
        </>
      }
      actions={
        <>
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy} autoFocus>{t('back')}</button>
          <button type="button" className="btn" onClick={onConfirm} disabled={busy || disabled}>
            {t(restore ? (busy ? 'restoring' : warning ? 'restoreAnyway' : 'restore') : (busy ? 'publishing' : warning ? 'anyway' : 'confirm'))}
          </button>
        </>
      }
    >
      {children && <div className="release-confirm__details stack">{children}</div>}
      {warning && <p className="alert alert--error" role="alert">{warning}</p>}
    </ConfirmDialog>
  );
}
