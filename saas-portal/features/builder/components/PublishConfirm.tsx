'use client';
import type { AppConfig } from '@saas/schema';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { describePublish } from '../lib/publish-diff';
import { ReleaseConfirm, type ReleaseConfirmProps } from './ReleaseConfirm';

export function PublishConfirm({
  base, merchantId, draft, ...confirmation
}: Omit<ReleaseConfirmProps, 'targetVersion'> & { base: string; merchantId: string; draft: AppConfig }) {
  const t = useTranslations('builder');
  const common = useTranslations('common');
  const { liveVersion } = confirmation;
  const [live, setLive] = useState<AppConfig | null>();
  const [comparisonFailed, setComparisonFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!liveVersion) return;
    let cancelled = false;
    api<{ config: AppConfig }>(`${base}/releases/${liveVersion}`, { merchantId })
      .then((r) => { if (!cancelled) setLive(r.config); })
      .catch(() => { if (!cancelled) setComparisonFailed(true); });
    return () => { cancelled = true; };
  }, [base, merchantId, liveVersion, attempt]);

  const changes = liveVersion && live === undefined ? null : describePublish(live ?? null, draft, t);
  const loading = changes === null && !comparisonFailed;

  return (
    <ReleaseConfirm {...confirmation} disabled={changes === null}>
      {loading && <p className="muted" role="status">{t('publish.comparing')}</p>}
      {comparisonFailed && (
        <div className="stack">
          <p role="alert">{t('publish.compareFailed')}</p>
          <div>
            <button type="button" className="btn btn--ghost" onClick={() => {
              setComparisonFailed(false);
              setAttempt((n) => n + 1);
            }}>{common('retry')}</button>
          </div>
        </div>
      )}
      {!!changes?.length && (
        <div>
          <strong>{t(liveVersion ? 'publish.changes' : 'publish.first')}</strong>
          <ul>
            {changes.map((change) => <li key={change}>{change}</li>)}
          </ul>
        </div>
      )}
      {changes?.length === 0 && <p>{t('publish.same')}</p>}
    </ReleaseConfirm>
  );
}
