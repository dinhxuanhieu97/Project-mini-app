import type { TemplateView } from '@saas/schema';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { PhonePreview } from './TemplatePhone';

/** Chế độ chọn mẫu cho cửa hàng đang có: thẻ chỉ có một nút, không tạo cửa hàng mới. */
export interface PickAction {
  label: string;
  onPick: () => void;
  /** Mẫu cửa hàng đang dùng. */
  current?: boolean;
}

export function TemplateCard({ template: t, pick }: { template: TemplateView; pick?: PickAction }) {
  // Nền thẻ lấy từ màu của chính mẫu (HexColor đã kiểm ở schema), không có ảnh nền riêng.
  const tone = { '--tc': t.config.theme.primaryColor, '--tb': t.config.theme.backgroundColor } as CSSProperties;
  return (
    <article className="g-card" style={tone}>
      <div className="g-media">
        <div className="g-shot">
          <span className="g-badge">{t.industry}</span>
          <div className="g-device">
            <PhonePreview template={t} width={230} fit="host" />
          </div>
        </div>
        {pick ? (
          <button type="button" className="g-cover" onClick={pick.onPick} aria-label={`${pick.label}: ${t.name}`} tabIndex={-1} />
        ) : (
          <Link className="g-cover" href={`/mau/${t.slug}`} aria-label={`Xem trước ${t.name}`} tabIndex={-1} />
        )}
        {/* Máy có chuột: hai nút hiện khi rê chuột hoặc chọn bằng bàn phím. Màn cảm ứng: luôn thấy, nằm dưới ảnh. */}
        <div className="g-actions">
          <p className="g-sum">{t.summary}</p>
          {pick ? (
            <button type="button" className="btn" onClick={pick.onPick} aria-label={`${pick.label}: ${t.name}${pick.current ? ' (đang dùng)' : ''}`}>
              {pick.current ? 'Đang dùng' : pick.label}
            </button>
          ) : (
            <>
              <Link className="btn" href={`/mau/${t.slug}/tao`} aria-label={`Dùng mẫu ${t.name}`}>
                Dùng mẫu
              </Link>
              <Link className="btn btn--ghost" href={`/mau/${t.slug}`} aria-label={`Xem trước ${t.name}`}>
                Xem trước
              </Link>
            </>
          )}
        </div>
      </div>
      <h2 className="g-name">{t.name}</h2>
    </article>
  );
}
