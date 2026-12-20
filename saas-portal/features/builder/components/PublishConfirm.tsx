'use client';
import type { AppConfig } from '@saas/schema';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/client';
import { describePublish } from '../lib/publish-diff';
import { ReleaseConfirm, type ReleaseConfirmProps } from './ReleaseConfirm';

export function PublishConfirm({
  base, merchantId, draft, ...confirmation
}: Omit<ReleaseConfirmProps, 'targetVersion'> & { base: string; merchantId: string; draft: AppConfig }) {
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

  const changes = liveVersion && live === undefined ? null : describePublish(live ?? null, draft);
  const loading = changes === null && !comparisonFailed;

  return (
    <ReleaseConfirm {...confirmation} disabled={changes === null}>
      {loading && <p className="muted" role="status">Đang so với bản đang chạy…</p>}
      {comparisonFailed && (
        <div className="stack">
          <p role="alert">Chưa tải được bản đang chạy. Bạn thử lại nhé.</p>
          <div>
            <button type="button" className="btn btn--ghost" onClick={() => {
              setComparisonFailed(false);
              setAttempt((n) => n + 1);
            }}>Thử lại</button>
          </div>
        </div>
      )}
      {!!changes?.length && (
        <div>
          <strong>{liveVersion ? 'Thay đổi so với bản đang chạy' : 'Nội dung xuất bản'}</strong>
          <ul>
            {changes.map((change) => <li key={change}>{change}</li>)}
          </ul>
        </div>
      )}
      {changes?.length === 0 && <p>Giao diện giống bản đang chạy. Thao tác này sẽ tạo thêm một phiên bản.</p>}
    </ReleaseConfirm>
  );
}
