'use client';
import type { AppConfig, StagedCounts } from '@saas/schema';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { describePublish } from '../lib/publish-diff';
import { ReleaseConfirm, type ReleaseConfirmProps } from './ReleaseConfirm';

export function PublishConfirm({
  base, merchantId, draft, staged, ...confirmation
}: Omit<ReleaseConfirmProps, 'targetVersion'> & { base: string; merchantId: string; draft: AppConfig; staged: StagedCounts }) {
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
      {/* Đứng đầu: đây là phần không quay lại được bằng Khôi phục phiên bản. */}
      {staged.add > 0 && <p>{t('publish.stagedAdd', { n: staged.add })}</p>}
      {staged.remove > 0 && <p className="alert alert--warn">{t('publish.stagedRemove', { n: staged.remove })}</p>}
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
