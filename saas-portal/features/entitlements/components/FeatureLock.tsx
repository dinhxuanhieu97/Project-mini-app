'use client';
import type { FeatureLockReason } from '@saas/schema';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Icon } from '../../../components/ui/IconButton';
import type { LockReason } from '../lib/locks';

function LockMessage({ reason }: { reason: LockReason }) {
  const t = useTranslations('common.lock');
  return t(reason);
}

function LockActions({ reason, close }: { reason: LockReason; close: () => void }) {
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
    </>
  );
}

export function LockDialog({ label, reason, close }: { label: string; reason: LockReason; close: () => void }) {
  return (
    <ConfirmDialog title={label} summary={<LockMessage reason={reason} />} busy={false} onCancel={close}
      actions={<LockActions reason={reason} close={close} />} />
  );
}

/** Nút thật để Enter và phím cách mở hộp thoại mà không rời trang hay gửi biểu mẫu. */
export function LockedButton({ label, reason = 'admin', className = 'btn btn--ghost', children, current }: {
  label: string;
  reason: LockReason | undefined;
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
      {open && createPortal(<LockDialog label={label} reason={reason} close={() => setOpen(false)} />, document.body)}
    </>
  );
}

export function LockNotice({ reason = 'admin', children }: { reason: FeatureLockReason | undefined; children: ReactNode }) {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <div className="alert feature-notice">
      <div role="status">{children} <LockMessage reason={reason} /></div>
      <div className="actions"><LockActions reason={reason} close={() => setClosed(true)} /></div>
    </div>
  );
}
