'use client';
import { useTranslations } from 'use-intl';
import type { ReactNode } from 'react';
import { QrCode } from './QrCode';

/** Khung hướng dẫn mở cửa hàng bằng mã QR: bên trái là tên và các bước, bên phải là mã. */
export function ScanGuide({ name, url, status, titleId }: { name: string; url: string; status: string; titleId?: string }) {
  const t = useTranslations('common.guide');
  const strong = { b: (text: ReactNode) => <strong>{text}</strong> };
  return (
    <div className="scan-guide">
      <div className="scan-guide__info">
        <div className="scan-guide__shop">
          <span className="scan-guide__logo" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
          <div>
            <h2 id={titleId}>{name}</h2>
            <p className="muted">{status}</p>
          </div>
        </div>
        <h3>{t('title')}</h3>
        <ol>
          <li>{t.rich('open', strong)}</li>
          <li>{t.rich('tap', strong)}</li>
          <li>{t.rich('scan', strong)}</li>
        </ol>
        <p className="muted">{t('note')}</p>
      </div>
      <figure className="scan-guide__panel">
        <div className="scan-guide__card">
          <QrCode className="scan-guide__qr" text={url} label={t('qrLabel', { name })} />
          <figcaption>{t('caption')}</figcaption>
        </div>
      </figure>
    </div>
  );
}
