'use client';
import type { AppConfig, TemplateView } from '@saas/schema';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { FLASH_KEY } from '../../../lib/session-keys';
import { Gallery } from '../../templates/components/Gallery';
import { Preview } from './Preview';
import { useBlockData } from './useBlockData';

interface Draft {
  revision: number;
  config: AppConfig;
  templateId: string | null;
}

/**
 * Đổi mẫu cho cửa hàng đang có (S169), nằm trong Kho mẫu (`/kho-mau?doi=1`): chọn mẫu → xem thử bằng hàng của shop → dùng.
 * Chưa bấm "Dùng giao diện này" thì chưa ghi gì. Danh sách mẫu dùng chung với Kho mẫu.
 */
export function SwitchTemplate({ templates }: { templates: TemplateView[] }) {
  const { shop, isManager } = useShop();
  const router = useRouter();
  const base = `/api/proxy/manage/apps/${shop.appId}`;
  const m = shop.id;
  const data = useBlockData(m);
  const [draft, setDraft] = useState<Draft>();
  const [picked, setPicked] = useState<TemplateView>();
  const [next, setNext] = useState<AppConfig>();
  const [showing, setShowing] = useState<'next' | 'current'>('next');
  const [importSample, setImportSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [loadError, setLoadError] = useState<unknown>();
  const heading = useRef<HTMLHeadingElement>(null);

  const loadDraft = useCallback(() => {
    setLoadError(undefined);
    api<Draft>(`${base}/draft`, { merchantId: m }).then(setDraft, setLoadError);
  }, [base, m]);
  useEffect(loadDraft, [loadDraft]);

  const loadPreview = (t: TemplateView) => {
    setPicked(t);
    setNext(undefined);
    setShowing('next');
    setError(undefined);
    setLoadError(undefined);
    api<{ config: AppConfig }>(`${base}/draft/template/${t.slug}`, { merchantId: m }).then((r) => setNext(r.config), setLoadError);
  };

  // Sang bước khác thì về đầu trang và đọc lại tiêu đề.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [picked]);

  async function use(t: TemplateView) {
    if (!draft) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`${base}/draft/template`, { method: 'POST', merchantId: m, json: { revision: draft.revision, templateSlug: t.slug, ...(importSample ? { importSample: true } : {}) } });
      sessionStorage.setItem(
        FLASH_KEY,
        `Đã đổi sang mẫu ${t.name}.${importSample ? ' Hàng mẫu đã thêm vào kho ở trạng thái ẩn.' : ''} Khách chưa thấy gì cho đến khi bạn xuất bản.`,
      );
      router.push('/builder');
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  if (!isManager) return <div className="alert">Chỉ chủ cửa hàng hoặc quản lý mới đổi được mẫu.</div>;
  if (loadError !== undefined && !picked) return <LoadError error={loadError} onRetry={loadDraft} />;
  if (!draft) return <p className="muted" role="status">Đang tải…</p>;

  if (picked) {
    return (
      <div className="switcher">
        <div className="switcher__head stack">
          <button type="button" className="btn btn--link switcher__back" disabled={busy} onClick={() => (setPicked(undefined), setLoadError(undefined))}>
            ← Chọn mẫu khác
          </button>
          <h1 ref={heading} tabIndex={-1}>
            Cửa hàng của bạn với mẫu {picked.name}
          </h1>
          {loadError !== undefined && <LoadError error={loadError} onRetry={() => loadPreview(picked)} />}
        </div>
        {!loadError && (
          <div className="switcher__view">
            <div className="view-switch" role="group" aria-label="So giao diện">
              <button type="button" aria-pressed={showing === 'next'} onClick={() => setShowing('next')}>
                Mẫu mới
              </button>
              <button type="button" aria-pressed={showing === 'current'} onClick={() => setShowing('current')}>
                Đang dùng
              </button>
            </div>
            {next ? (
              <Preview key={showing} config={showing === 'next' ? next : draft.config} data={data} shopName={shop.name} title={null} />
            ) : (
              <p className="muted" role="status">
                Đang dựng thử với hàng của bạn…
              </p>
            )}
          </div>
        )}
        {!loadError && (
          <div className="card switcher__facts">
            <div>
              <strong>Sẽ đổi</strong>
              <p className="muted">Màu sắc, nền, thứ tự và kiểu các khối ở trang chủ, kiểu thanh menu. Màu bạn chọn riêng cho từng khối sẽ theo mẫu mới.</p>
            </div>
            <div>
              <strong>Giữ nguyên</strong>
              <p className="muted">Sản phẩm, dịch vụ, đơn hàng, lịch hẹn, khách, ảnh, banner, chữ và các nút bạn đã đặt.</p>
            </div>
            <label className="switcher__import">
              <input type="checkbox" checked={importSample} disabled={busy} onChange={(e) => setImportSample(e.target.checked)} />
              <span>
                <strong>Nhập dữ liệu từ mẫu</strong>
                <small className="muted">
                  Thêm sản phẩm, dịch vụ, danh mục, banner và ưu đãi của mẫu vào kho, ở trạng thái ẩn. Hàng đang có giữ nguyên. Bạn tự bật những mục muốn dùng. “Quay lại giao diện cũ” không gỡ các mục này.
                </small>
              </span>
            </label>
            <p className="muted">Khách chưa thấy gì cho đến khi bạn xuất bản. Không ưng thì quay lại giao diện cũ được.</p>
            <ErrorBox error={error} />
            <button type="button" className="btn" disabled={busy || !next} onClick={() => use(picked)}>
              {busy ? 'Đang đổi…' : 'Dùng giao diện này'}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <div>
        <button type="button" className="btn btn--link switcher__back" onClick={() => router.push('/builder')}>
          ← Quay lại trang Giao diện
        </button>
        <h1 ref={heading} tabIndex={-1}>
          Chọn mẫu mới
        </h1>
        <p className="g-lead">Bấm một mẫu để xem thử với hàng của bạn. Hàng, đơn, lịch và khách giữ nguyên.</p>
      </div>
      <Gallery templates={templates} pick={(t) => ({ label: 'Xem thử', onPick: () => loadPreview(t), current: t.slug === draft.templateId })} />
    </>
  );
}
