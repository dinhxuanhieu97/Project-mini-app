'use client';
import { ZaloPreviewCard } from './ZaloPreviewCard';
import type { AppConfig, SetupStatus, StagedCounts } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { previewConfig } from '../../builder/lib/builder';
import { api, ApiFail, isPublishReplace, isRevisionConflict } from '../../../lib/client';
import { Preview } from '../../builder/components/Preview';
import { useBlockData } from '../../builder/components/useBlockData';
import { PublishConfirm } from '../../builder/components/PublishConfirm';
import { LiveFrame } from './LiveFrame';
import { PublishedDialog } from '../../builder/components/PublishedDialog';
import { currentVersion, type Release } from '../../builder/lib/releases';
import { PublishWarning } from '../../setup/components/PublishWarning';
import { SampleImages, readOutdatedImages } from '../../templates/components/SampleImages';
import { SetupGuide, readSetup } from '../../setup/components/SetupGuide';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { Loading } from '../../../components/ui/Loading';
import { DeviceFrame } from '../../../components/ui/DeviceFrame';
import { useFormat } from '../../../lib/i18n/provider';
import { Icon } from '../../../components/ui/IconButton';

interface Draft {
  revision: number;
  config: AppConfig;
  staged: StagedCounts;
}
export function Overview({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
  const t = useTranslations('overview');
  const format = useFormat();
  const base = `/api/proxy/manage/apps/${shop.appId}`;
  const m = shop.id;
  const [draft, setDraft] = useState<Draft>();
  const [releases, setReleases] = useState<Release[]>([]);
  const live = releases.find((r) => r.published);
  /** Hai khung nhắc ở đầu trang: đọc cùng lúc với bản nháp, hiện sau thì đẩy các nút xuống. */
  const [tips, setTips] = useState<{ setup: SetupStatus | undefined; outdated: number }>();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [replaceWarning, setReplaceWarning] = useState<string>();
  const [preview, setPreview] = useState(0);
  const [view, setView] = useState<'draft' | 'live'>('draft');
  const [contentVersion, setContentVersion] = useState(0);
  const data = useBlockData(m, contentVersion);
  const draftPreview = useMemo(() => (draft ? previewConfig(draft.config) : null), [draft]);

  const load = useCallback(async () => {
    const [d, r] = await Promise.all([api<Draft>(`${base}/draft`, { merchantId: m }), api<Release[]>(`${base}/releases`, { merchantId: m })]);
    setDraft(d);
    setReleases(r);
  }, [base, m]);

  useEffect(() => {
    load().catch(setError);
    void Promise.all([canEdit ? readSetup(m) : undefined, readOutdatedImages(m)]).then(([setup, outdated]) => setTips({ setup, outdated }));
  }, [load, canEdit, m]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(undefined);
    setNotice('');
    try {
      const msg = await action();
      setNotice(msg);
    } catch (e) {
      // Cần đồng ý đưa cửa hàng khác về bản nháp: giữ hộp xác nhận, hiện cảnh báo trong đó.
      if (isPublishReplace(e)) return setReplaceWarning(e.message);
      setConfirming(false);
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function release() {
    const latest = await api<Release[]>(`${base}/releases`, { merchantId: m });
    if (currentVersion(latest) !== live?.version) {
      setReleases(latest);
      throw new Error(t('releaseChanged'));
    }
    const r = await api<Release>(`${base}/releases`, { method: 'POST', merchantId: m, json: { revision: draft!.revision, replaceOtherShop: !!replaceWarning } }).catch((e) => {
      if (isRevisionConflict(e)) throw new ApiFail(409, 'REVISION_CONFLICT', t('draftConflict'));
      throw e;
    });
    setReleases([r, ...latest.map((release) => ({ ...release, published: false }))]);
    setDraft((d) => d && { ...d, staged: { add: 0, remove: 0 } });
    setContentVersion((n) => n + 1);
    setPreview((n) => n + 1);
    setView('live');
    setConfirming(false);
    setReplaceWarning(undefined);
    setPublished(true);
    return t('published', { version: r.version });
  }

  const publish = () => run(release);
  const conflict = isRevisionConflict(error);
  const askPublish = () => {
    if (!conflict) setConfirming(true);
  };

  if (!draft || !tips) return error ? <LoadError error={error} /> : <Loading shape="page" count={3} size="l" />;
  const appUrl = `${runtimeUrl}/?merchantId=${shop.id}`;

  return (
    <div className="overview">
      <div className="stack">
        <h1>{t('title')}</h1>
        <SetupGuide initial={tips.setup} version={live?.version ?? 0} onPublish={askPublish} unsaved={false} busy={busy || conflict} />
        <SampleImages
          initial={tips.outdated}
          onUpdated={() => {
            setContentVersion((n) => n + 1);
            setPreview((n) => n + 1);
          }}
        />
        <ErrorBox error={error} keep={!!conflict} />
        {conflict && (
          <button type="button" className="btn btn--ghost" onClick={async () => {
            setBusy(true);
            try {
              await load();
              setError(undefined);
            } catch {
              setError(new ApiFail(409, 'REVISION_CONFLICT', t('reloadFailed')));
            } finally {
              setBusy(false);
            }
          }} disabled={busy}>
            {t('loadLatest')}
          </button>
        )}
        {notice && (
          <StatusNotice>
            {notice}
          </StatusNotice>
        )}
        {published && <PublishedDialog appUrl={appUrl} onClose={() => setPublished(false)} />}
        {showQr && live && <PublishedDialog appUrl={appUrl} version={live.version} onClose={() => setShowQr(false)} />}
        {confirming && (
          <PublishConfirm base={base} merchantId={m} draft={draft.config} staged={draft.staged} shopName={shop.name} liveVersion={live?.version} busy={busy} onConfirm={publish} warning={replaceWarning} onCancel={() => { setConfirming(false); setReplaceWarning(undefined); }} />
        )}
        <section className="card">
          <h2>{t('web.title')}</h2>
          <p className="muted">
            {live ? t('web.current', { version: live.version, at: format.dateTime(live.createdAt) }) : t('web.none')}
          </p>
          <p className="muted">{t('web.help')}</p>
          <PublishWarning version={live?.version ?? 0} />
          <div className="actions">
            <button type="button" className="btn" onClick={askPublish} disabled={!canEdit || busy || conflict}>
              {t('publish')}
            </button>
            {live && (
              <button type="button" className="btn btn--ghost" onClick={() => setShowQr(true)}>
                {t('web.qr')}
              </button>
            )}
          </div>
        </section>
        <ZaloPreviewCard runtimeUrl={runtimeUrl} />
        <section className="card">
          <h2>{t('brand.title')}</h2>
          <p className="muted">{t('brand.help')}</p>
          <Link href="/builder" className="btn btn--ghost">
            {t('brand.open')}
          </Link>
        </section>
      </div>
      <div className="preview">
        <div className="preview__bar">
          <div className="view-switch" role="group" aria-label={t('preview.group')}>
            <button type="button" aria-pressed={view === 'draft'} onClick={() => setView('draft')}>
              {t('preview.draft')}
            </button>
            <button type="button" aria-pressed={view === 'live'} onClick={() => setView('live')}>
              {t('preview.live')}
            </button>
          </div>
          {view === 'live' && live && (
            <div className="preview__links">
              <button type="button" className="btn btn--ghost btn--icon" onClick={() => setPreview((n) => n + 1)}>
                <Icon icon="reload" />
                {t('preview.reload')}
              </button>
              <a className="btn btn--ghost" href={appUrl} target="_blank" rel="noreferrer">
                {t('preview.newTab')}
              </a>
            </div>
          )}
        </div>
        {view === 'draft' ? (
          <Preview config={draftPreview} data={data} title={null} shopName={shop.name} />
        ) : live ? (
          <DeviceFrame>
            <LiveFrame key={preview} src={appUrl} />
          </DeviceFrame>
        ) : (
          <div className="preview__empty">{t('preview.empty')}</div>
        )}
      </div>
    </div>
  );
}
