'use client';
import { PhonePreview } from '../../builder/components/PhonePreview';
import type { AppConfig } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { checkConfig } from '../../builder/lib/builder';
import { api, isRevisionConflict } from '../../../lib/client';
import { Preview } from '../../builder/components/Preview';
import { useBlockData } from '../../builder/components/useBlockData';
import { PublishConfirm } from '../../builder/components/PublishConfirm';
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
interface Release {
  version: number;
  createdAt: string;
  published: boolean;
}

export function Overview({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
  const base = `/api/proxy/manage/apps/${shop.appId}`;
  const m = shop.id;
  const [draft, setDraft] = useState<Draft>();
  const [releases, setReleases] = useState<Release[]>([]);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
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
      await load();
      setNotice(msg);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function release() {
    const r = await api<{ version: number }>(`${base}/releases`, { method: 'POST', merchantId: m, json: { revision: draft!.revision } }).catch(async (e) => {
      // Nháp đã đổi ở nơi khác: nạp bản mới để hộp xác nhận liệt kê lại thay đổi, người dùng phải bấm lần nữa.
      if (isRevisionConflict(e)) await load();
      throw e;
    });
    setPreview((n) => n + 1);
    setView('live');
    setConfirming(false);
    return `Đã xuất bản phiên bản ${r.version}.`;
  }

  const publish = () => run(release);
  const askPublish = () => setConfirming(true);

  if (!draft) return error ? <LoadError error={error} /> : <p>Đang tải…</p>;
  const live = releases.find((r) => r.published);
  const appUrl = `${runtimeUrl}/?merchantId=${shop.id}`;

  return (
    <div className="overview">
      <div className="stack">
        <h1>Tổng quan</h1>
        <SetupGuide version={live?.version ?? 0} onPublish={askPublish} unsaved={false} busy={busy} />
        <SampleImages
          onUpdated={() => {
            setContentVersion((n) => n + 1);
            setPreview((n) => n + 1);
          }}
        />
        <ErrorBox error={error} />
        {notice && (
          <StatusNotice>
            {notice}
          </StatusNotice>
        )}
        {confirming && (
          <PublishConfirm base={base} merchantId={m} draft={draft.config} liveVersion={live?.version ?? 0} busy={busy} onConfirm={publish} onCancel={() => setConfirming(false)} />
        )}
        <section className="card">
          <h2>Xuất bản</h2>
          <p className="muted">
            {live ? `Đang chạy: phiên bản ${live.version}, ${new Date(live.createdAt).toLocaleString('vi-VN')}.` : 'Chưa xuất bản. Khách chưa mở được Mini App.'}
          </p>
          <p className="muted">Giao diện cần xuất bản mới thay đổi. Banner, dịch vụ, ưu đãi, tin tức thì khách thấy ngay khi lưu.</p>
          <PublishWarning version={live?.version ?? 0} />
          <button type="button" className="btn" onClick={askPublish} disabled={!canEdit || busy}>
            Xuất bản bản nháp
          </button>
        </section>
        <section className="card">
          <h2>Mở cho khách trên Zalo</h2>
          <p className="muted">Chưa mở cho khách trên Zalo. Bạn có thể tạo mã để xem thử bản nháp đã lưu.</p>
          <p><strong>Bản thử trong Zalo: chưa có</strong></p>
          <p className="muted">Cần đăng ký Mini App với Zalo trước để có bản thử trong Zalo.</p>
          <PhonePreview key={shop.id} runtimeUrl={runtimeUrl} />
        </section>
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
              Khách thấy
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
            <iframe key={preview} src={appUrl} title="Xem trước Mini App" />
          </DeviceFrame>
        ) : (
          <div className="preview__empty">Xuất bản để khách mở được Mini App. Bản đã lưu xem ở mục “Bản nháp”.</div>
        )}
      </div>
    </div>
  );
}
