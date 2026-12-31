'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Icon } from '../../../components/ui/IconButton';
import type { LockReason } from '../lib/locks';
import { contactLinksOf, featurePriceOf, fetchSalesInfo, type SalesInfo } from '../lib/sales-info';

function useSalesInfo(reason: LockReason, initial?: SalesInfo | null) {
  const needs = reason === 'addon' || reason === 'admin';
  const [info, setInfo] = useState<SalesInfo | null>(initial ?? null);
  useEffect(() => {
    if (!needs || initial !== undefined) return;
    let active = true;
    void fetchSalesInfo().then((data) => {
      if (active) setInfo(data);
    });
    return () => {
      active = false;
    };
  }, [needs, initial]);
  return needs ? info : null;
}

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
  const lock = useTranslations('common.lock');
  const shell = useTranslations('shell');
  const contact = reason === 'addon' || reason === 'admin' ? contactLinksOf(salesInfo) : null;
  return (
    <>
      <button type="button" className="btn btn--ghost" onClick={close}>{t('close')}</button>
      {reason === 'plan' && (
        <Link className="btn" href="/addons" onClick={(event) => { if (!event.defaultPrevented) close(); }}>
          {shell('seePlan')}
        </Link>
      )}
      {contact?.zalo && (
        <a className="btn btn--ghost" href={contact.zalo} target="_blank" rel="noopener noreferrer">
          {lock('chatZalo')}
        </a>
      )}
      {contact?.hotline && (
        <a className="btn" href={contact.hotline.href} aria-label={`${lock('callSupport')} ${contact.hotline.display}`}>
          {lock('callSupport')}
        </a>
      )}
      {contact?.email && (
        <a className="feature-lock__email" href={contact.email.href}>
          {contact.email.display}
        </a>
      )}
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
  const salesInfo = useSalesInfo(reason, initialSalesInfo);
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
  const salesInfo = useSalesInfo(reason, initialSalesInfo);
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
