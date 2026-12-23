'use client';
import type { SetupStatus } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { publishWarning } from '../lib/setup';
import { useShop } from '../../../components/layout/Shell';

/** Đặt cạnh nút xuất bản. Chỉ nhắc, không chặn. `version` đổi (vừa xuất bản) thì đọc lại. */
export function PublishWarning({ version }: { version: number }) {
  const t = useTranslations('setup');
  const { shop, canEdit } = useShop();
  const [status, setStatus] = useState<SetupStatus>();

  useEffect(() => {
    if (!canEdit) return;
    setStatus(undefined);
    // Không đọc được thì bỏ qua lời nhắc; nút xuất bản vẫn dùng bình thường.
    api<SetupStatus>('/api/proxy/manage/setup', { merchantId: shop.id }).then(setStatus, () => undefined);
  }, [shop.id, canEdit, version]);

  const warning = status && publishWarning(status, t);
  if (!warning) return null;
  return (
    <div className="alert alert--warn" role="note">
      {warning.text}
      {warning.action && (
        <>
          {' '}
          <Link href={warning.action.href}>{warning.action.label}</Link>
        </>
      )}
    </div>
  );
}
