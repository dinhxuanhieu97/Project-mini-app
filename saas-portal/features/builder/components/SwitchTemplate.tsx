'use client';
import '../../../app/mau/gallery.css';
import type { BlockData } from '@saas/blocks';
import type { AppConfig, TemplateView } from '@saas/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/client';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { PhonePreview } from '../../templates/components/TemplatePhone';
import { Preview } from './Preview';

/**
 * Đổi mẫu cho cửa hàng đang có (S169): chọn mẫu → xem thử bằng hàng của shop → dùng.
 * Chưa bấm "Dùng giao diện này" thì chưa ghi gì.
 */
export function SwitchTemplate({
  base,
  merchantId,
  shopName,
  data,
  current,
  currentTemplate,
  busy,
  error,
  onUse,
  onClose,
}: {
  /** `/api/proxy/manage/apps/<appId>` */
  base: string;
  merchantId: string;
  shopName: string;
  data?: BlockData;
  current: AppConfig;
  currentTemplate: string | null;
  busy: boolean;
  error: unknown;
  onUse: (template: TemplateView) => void;
  onClose: () => void;
}) {
  const [templates, setTemplates] = useState<TemplateView[]>();
  const [loadError, setLoadError] = useState<unknown>();
  const [picked, setPicked] = useState<TemplateView>();
  const [next, setNext] = useState<AppConfig>();
  const [showing, setShowing] = useState<'next' | 'current'>('next');
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => {
    setLoadError(undefined);
    api<TemplateView[]>('/api/templates').then(setTemplates, setLoadError);
  }, []);
  useEffect(load, [load]);

  const loadPreview = useCallback(
    (t: TemplateView) => {
      setPicked(t);
      setNext(undefined);
      setShowing('next');
      setLoadError(undefined);
      api<{ config: AppConfig }>(`${base}/draft/template/${t.slug}`, { merchantId }).then((r) => setNext(r.config), setLoadError);
    },
    [base, merchantId],
  );

  // Sang bước khác thì về đầu trang và đọc lại tiêu đề, không để người dùng đứng giữa danh sách cũ.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [picked]);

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
              <Preview key={showing} config={showing === 'next' ? next : current} data={data} shopName={shopName} title={null} />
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
            <p className="muted">Khách chưa thấy gì cho đến khi bạn xuất bản. Không ưng thì quay lại giao diện cũ được.</p>
            <ErrorBox error={error} />
            <button type="button" className="btn" disabled={busy || !next} onClick={() => onUse(picked)}>
              {busy ? 'Đang đổi…' : 'Dùng giao diện này'}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack">
      <button type="button" className="btn btn--link switcher__back" onClick={onClose}>
        ← Quay lại trang Giao diện
      </button>
      <h1 ref={heading} tabIndex={-1}>
        Chọn mẫu mới
      </h1>
      <p className="muted">Bấm một mẫu để xem thử với hàng của bạn. Hàng, đơn, lịch và khách giữ nguyên.</p>
      {loadError !== undefined ? (
        <LoadError error={loadError} onRetry={load} />
      ) : !templates ? (
        <p className="muted" role="status">
          Đang tải các mẫu…
        </p>
      ) : (
        <ul className="switcher__grid">
          {templates.map((t) => (
            <li key={t.slug} className="switcher__card">
              <div className="switcher__shot" aria-hidden="true">
                <PhonePreview template={t} width={230} fit="host" />
              </div>
              <div className="switcher__name">
                <strong>{t.name}</strong>
                <small className="muted">{t.slug === currentTemplate ? 'Đang dùng' : t.industry}</small>
              </div>
              {/* Phủ cả thẻ: khung điện thoại có nút bên trong nên không đặt được vào trong một nút. */}
              <button type="button" className="switcher__pick" onClick={() => loadPreview(t)} aria-label={`Xem thử mẫu ${t.name}${t.slug === currentTemplate ? ' (đang dùng)' : ''}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
