'use client';
import { ZaloPreviewCard } from './ZaloPreviewCard';
import type { AppConfig } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { checkConfig } from '../../builder/lib/builder';
import { api, ApiFail, isPublishReplace, isRevisionConflict } from '../../../lib/client';
import { Preview } from '../../builder/components/Preview';
import { useBlockData } from '../../builder/components/useBlockData';
import { PublishConfirm } from '../../builder/components/PublishConfirm';
import { LiveFrame } from './LiveFrame';
import { PublishedDialog } from '../../builder/components/PublishedDialog';
import { currentVersion, RELEASE_CHANGED, RELEASE_DRAFT_CONFLICT, type Release } from '../../builder/lib/releases';
import { PublishWarning } from '../../setup/components/PublishWarning';
import { SampleImages } from '../../templates/components/SampleImages';
import { SetupGuide } from '../../setup/components/SetupGuide';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { DeviceFrame } from '../../../components/ui/DeviceFrame';

interface Draft {
  revision: number;
  config: AppConfig;
}
export function Overview({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
  const base = `/api/proxy/manage/apps/${shop.appId}`;
  const m = shop.id;
  const [draft, setDraft] = useState<Draft>();
  const [releases, setReleases] = useState<Release[]>([]);
  const live = releases.find((r) => r.published);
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
  const draftPreview = useMemo(() => (draft ? checkConfig(draft.config).preview : null), [draft]);

  const load = useCallback(async () => {
    const [d, r] = await Promise.all([api<Draft>(`${base}/draft`, { merchantId: m }), api<Release[]>(`${base}/releases`, { merchantId: m })]);
    setDraft(d);
    setReleases(r);
  }, [base, m]);

  useEffect(() => {
    load().catch(setError);
  }, [load]);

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
      throw new Error(RELEASE_CHANGED);
    }
    const r = await api<Release>(`${base}/releases`, { method: 'POST', merchantId: m, json: { revision: draft!.revision, replaceOtherShop: !!replaceWarning } }).catch((e) => {
      if (isRevisionConflict(e)) throw new ApiFail(409, 'REVISION_CONFLICT', RELEASE_DRAFT_CONFLICT);
      throw e;
    });
    setReleases([r, ...latest.map((release) => ({ ...release, published: false }))]);
    setPreview((n) => n + 1);
    setView('live');
    setConfirming(false);
    setReplaceWarning(undefined);
    setPublished(true);
    return `Đã xuất bản phiên bản ${r.version}.`;
  }

  const publish = () => run(release);
  const conflict = isRevisionConflict(error);
  const askPublish = () => {
    if (!conflict) setConfirming(true);
  };

  if (!draft) return error ? <LoadError error={error} /> : <p>Đang tải…</p>;
  const appUrl = `${runtimeUrl}/?merchantId=${shop.id}`;

  return (
    <div className="overview">
      <div className="stack">
        <h1>Tổng quan</h1>
        <SetupGuide version={live?.version ?? 0} onPublish={askPublish} unsaved={false} busy={busy || conflict} />
        <SampleImages
          onUpdated={() => {
            setContentVersion((n) => n + 1);
            setPreview((n) => n + 1);
          }}
        />
        <ErrorBox error={error} />
        {conflict && (
          <button type="button" className="btn btn--ghost" onClick={async () => {
            setBusy(true);
            try {
              await load();
              setError(undefined);
            } catch {
              setError(new ApiFail(409, 'REVISION_CONFLICT', 'Chưa tải được bản nháp mới nhất. Hãy kiểm tra kết nối rồi thử tải lại.'));
            } finally {
              setBusy(false);
            }
          }} disabled={busy}>
            Tải bản nháp mới nhất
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
          <PublishConfirm base={base} merchantId={m} draft={draft.config} shopName={shop.name} liveVersion={live?.version} busy={busy} onConfirm={publish} warning={replaceWarning} onCancel={() => { setConfirming(false); setReplaceWarning(undefined); }} />
        )}
        <section className="card">
          <h2>Bản web</h2>
          <p className="muted">
            {live ? `Đang dùng phiên bản ${live.version} · ${new Date(live.createdAt).toLocaleString('vi-VN')}.` : 'Chưa xuất bản.'}
          </p>
          <p className="muted">Sửa giao diện xong, bấm Xuất bản để cập nhật bản web. Banner, dịch vụ, ưu đãi và tin tức đổi ngay khi lưu.</p>
          <PublishWarning version={live?.version ?? 0} />
          <div className="actions">
            <button type="button" className="btn" onClick={askPublish} disabled={!canEdit || busy || conflict}>
              Xuất bản
            </button>
            {live && (
              <button type="button" className="btn btn--ghost" onClick={() => setShowQr(true)}>
                Mã QR bản web
              </button>
            )}
          </div>
        </section>
        <ZaloPreviewCard runtimeUrl={runtimeUrl} />
        <section className="card">
          <h2>Màu và tên cửa hàng</h2>
          <p className="muted">Đổi màu thương hiệu, tên hiển thị và khẩu hiệu ở trang Giao diện.</p>
          <Link href="/builder" className="btn btn--ghost">
            Mở Giao diện
          </Link>
        </section>
      </div>
      <div className="preview">
        <div className="preview__bar">
          <div className="view-switch" role="group" aria-label="Chọn bản xem trước">
            <button type="button" aria-pressed={view === 'draft'} onClick={() => setView('draft')}>
              Bản nháp
            </button>
            <button type="button" aria-pressed={view === 'live'} onClick={() => setView('live')}>
              Bản web
            </button>
          </div>
          {view === 'live' && live && (
            <div className="preview__links">
              <button type="button" className="btn btn--ghost" onClick={() => setPreview((n) => n + 1)}>
                Tải lại
              </button>
              <a className="btn btn--ghost" href={appUrl} target="_blank" rel="noreferrer">
                Mở tab mới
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
          <div className="preview__empty">Chưa xuất bản. Chọn “Bản nháp” để xem giao diện đã lưu.</div>
        )}
      </div>
    </div>
  );
}
