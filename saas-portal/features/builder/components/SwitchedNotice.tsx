'use client';
import type { SetupStatus, StagedCounts } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { sampleReminder } from '../../setup/lib/setup';

/** Hiện từ lúc đổi mẫu tới khi xuất bản hoặc quay lại (còn cả khi tải lại trang). */
export function SwitchedNotice({ merchantId, staged, disabled, onRestore }: { merchantId: string; staged: StagedCounts; disabled: boolean; onRestore: () => void }) {
  const t = useTranslations('builder.switched');
  const setup = useTranslations('setup');
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState<SetupStatus>();

  useEffect(() => {
    // Không đọc được thì bỏ lời nhắc hàng mẫu; phần quay lại vẫn dùng được.
    api<SetupStatus>('/api/proxy/manage/setup', { merchantId }).then(setStatus, () => undefined);
  }, [merchantId]);

  const samples = status && sampleReminder(status, setup);
  return (
    <section className="card switched" aria-labelledby="switched-title">
      <strong id="switched-title">{t('title')}</strong>
      {(staged.add > 0 || staged.remove > 0) && (
        <p>
          {staged.add > 0 && t('add', { n: staged.add })} {staged.remove > 0 && t('remove', { n: staged.remove })} {t('unseen')}
        </p>
      )}
      {samples && (
        <p className="muted">
          {samples.text} <Link href={samples.href}>{samples.label}</Link>
        </p>
      )}
      {asking ? (
        <div role="group" aria-labelledby="switched-ask">
          <p id="switched-ask">
            {t('ask')} {staged.add > 0 && t('askDemo')} {staged.remove > 0 && t('askOld')}
          </p>
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)} disabled={disabled} autoFocus>
              {t('keep')}
            </button>
            <button type="button" className="btn" onClick={onRestore} disabled={disabled}>
              {t('restore')}
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={() => setAsking(true)} disabled={disabled}>
            {t('restore')}
          </button>
        </div>
      )}
    </section>
  );
}
