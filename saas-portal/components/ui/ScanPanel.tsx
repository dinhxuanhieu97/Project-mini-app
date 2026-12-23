'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { QrCode } from './QrCode';

/**
 * Ô "Xem trên điện thoại" (S336): mã QR bên trái, lời dẫn quét bằng Zalo bên phải.
 * Màn rộng: mã QR, kèm liên kết nhỏ mở trên máy này. Màn hẹp hoặc cảm ứng không có gì để quét:
 * ẩn mã, liên kết thành nút chính.
 * Dùng chung cho trang xem trước mẫu và mã xem thử bản nháp.
 */
export function ScanPanel({
  url,
  label,
  note,
  touchNote,
  openLabel,
  children,
}: {
  url: string;
  label: string;
  /** Lời dẫn quét mã, hiện trên màn rộng. */
  note: ReactNode;
  /** Lời dẫn trên điện thoại, nơi không có mã để quét. */
  touchNote: ReactNode;
  openLabel: string;
  children?: ReactNode;
}) {
  const t = useTranslations('common.scan');
  return (
    <section className="scan-panel" aria-label={t('eyebrow')}>
      <QrCode className="scan-panel__qr" text={url} label={label} />
      <div className="scan-panel__text">
        <p className="scan-panel__eyebrow">{t('eyebrow')}</p>
        <h2 className="scan-panel__title">
          <span className="scan-panel__desk">{t('desktop')}</span>
          <span className="scan-panel__touch">{t('touch')}</span>
        </h2>
        <p className="scan-panel__note scan-panel__desk">{note}</p>
        <p className="scan-panel__note scan-panel__touch">{touchNote}</p>
        <a className="btn scan-panel__open" href={url} target="_blank" rel="noreferrer">
          {openLabel}
        </a>
        {children}
      </div>
    </section>
  );
}
