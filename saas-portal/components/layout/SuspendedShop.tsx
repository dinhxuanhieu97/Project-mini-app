'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { SupportLinks, useSalesInfo } from '../../features/entitlements/components/SupportLinks';
import type { SalesInfo } from '../../features/entitlements/lib/sales-info';

export function SuspendedShop({ owner, reason, reload, salesInfo }: {
  owner: boolean;
  reason?: string;
  /** true = đã hỏi được máy chủ. */
  reload: () => Promise<boolean>;
  salesInfo?: SalesInfo | null;
}) {
  const t = useTranslations('shell.suspended');
  const common = useTranslations('common');
  const info = useSalesInfo(true, salesInfo);
  // Vẫn tạm ngưng thì thẻ không đổi: chữ trên nút cho biết đã kiểm tra lại.
  const [state, setState] = useState<'idle' | 'busy' | 'checked'>('idle');
  const check = async () => {
    setState('busy');
    setState((await reload()) ? 'checked' : 'idle');
  };
  return (
    <section className="alert feature-notice flash" role="status">
      <h2>{t('title')}</h2>
      {!owner ? <div>{t('askOwner')}</div> : reason && <div>{t('reason', { reason })}</div>}
      <div>{t('impact')}</div>
      <div className="actions">
        <SupportLinks salesInfo={info} fallback={<span>{t('email')}</span>} />
        <button type="button" className="btn btn--ghost" onClick={check} disabled={state === 'busy'}>{state === 'busy' ? common('loading') : t('reload')}</button>
      </div>
      {state === 'checked' && <div>{t('still')}</div>}
    </section>
  );
}
