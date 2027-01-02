'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Icon } from '../../../components/ui/IconButton';
import type { LockReason } from '../lib/locks';
import { featurePriceOf, type SalesInfo } from '../lib/sales-info';
import { SupportLinks, useSalesInfo } from './SupportLinks';

const needsSupport = (reason: LockReason) => reason === 'addon' || reason === 'admin';

function LockMessage({ reason, featureKey, salesInfo }: { reason: LockReason; featureKey?: string; salesInfo?: SalesInfo | null }) {
  const t = useTranslations('common.lock');
  const locale = useLocale();
  const price = reason === 'addon' ? featurePriceOf(salesInfo, featureKey, locale) : null;
  return (
    <>
      {t(reason)}
      {price && <span className="feature-lock__price">{t('addonPrice', price)}</span>}
    </>
  );
}

function LockActions({ reason, close, salesInfo }: { reason: LockReason; close: () => void; salesInfo?: SalesInfo | null }) {
  const t = useTranslations('common');
  const shell = useTranslations('shell');
  return (
    <>
      <button type="button" className="btn btn--ghost" onClick={close}>{t('close')}</button>
      {reason === 'plan' && (
        <Link className="btn" href="/addons" onClick={(event) => { if (!event.defaultPrevented) close(); }}>
          {shell('seePlan')}
        </Link>
      )}
      <SupportLinks salesInfo={salesInfo} />
    </>
  );
}

export function LockDialog({
  label,
  reason,
  featureKey,
  salesInfo: initialSalesInfo,
  close,
}: {
  label: string;
  reason: LockReason;
  featureKey?: string;
  salesInfo?: SalesInfo | null;
  close: () => void;
}) {
  const salesInfo = useSalesInfo(needsSupport(reason), initialSalesInfo);
  return (
    <ConfirmDialog
      title={label}
      summary={<LockMessage reason={reason} featureKey={featureKey} salesInfo={salesInfo} />}
      busy={false}
      onCancel={close}
      actions={<LockActions reason={reason} close={close} salesInfo={salesInfo} />}
    />
  );
}

/** Nút thật để Enter và phím cách mở hộp thoại mà không rời trang hay gửi biểu mẫu. */
export function LockedButton({ label, reason = 'admin', featureKey, className = 'btn btn--ghost', children, current }: {
  label: string;
  reason: LockReason | undefined;
  featureKey?: string;
  className?: string;
  children?: ReactNode;
  current?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const t = useTranslations('common.lock');
  const name = t('label', { name: label });
  return (
    <>
      <button type="button" className={`feature-lock ${className}`} data-label={name} aria-label={name}
        aria-current={current ? 'page' : undefined} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children ?? label}
        <Icon icon="lock" />
      </button>
      {open && createPortal(<LockDialog label={label} reason={reason} featureKey={featureKey} close={() => setOpen(false)} />, document.body)}
    </>
  );
}

export function LockNotice({
  reason = 'admin',
  featureKey,
  salesInfo: initialSalesInfo,
  children,
}: {
  reason: LockReason | undefined;
  featureKey?: string;
  salesInfo?: SalesInfo | null;
  children: ReactNode;
}) {
  const [closed, setClosed] = useState(false);
  const salesInfo = useSalesInfo(needsSupport(reason), initialSalesInfo);
  if (closed) return null;
  return (
    <div className="alert feature-notice">
      <div role="status">
        {children} <LockMessage reason={reason} featureKey={featureKey} salesInfo={salesInfo} />
      </div>
      <div className="actions">
        <LockActions reason={reason} close={() => setClosed(true)} salesInfo={salesInfo} />
      </div>
    </div>
  );
}
