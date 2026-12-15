import type { TemplateView } from '@saas/schema';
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
  return (
    <article className="g-card">
      <div className="g-shot">
        <PhonePreview template={t} width={230} fit="host" />
        {pick ? (
          <button type="button" className="g-cover" onClick={pick.onPick} aria-label={`${pick.label}: ${t.name}`} tabIndex={-1} />
        ) : (
          <Link className="g-cover" href={`/mau/${t.slug}`} aria-label={`Xem trước ${t.name}`} tabIndex={-1} />
        )}
        {/* Chỉ hiện khi rê chuột hoặc đang chọn bằng bàn phím; trên cảm ứng, mô tả nằm ở trang Xem trước. */}
        <div className="g-about">
          <span className="g-ind">{t.industry}</span>
          <h2>{t.name}</h2>
          <p className="g-sum">{t.summary}</p>
        </div>
      </div>
      <div className="g-meta">
        <div className="g-btns">
          {pick ? (
            <button type="button" className="btn" onClick={pick.onPick} aria-label={`${pick.label}: ${t.name}${pick.current ? ' (đang dùng)' : ''}`}>
              {pick.current ? 'Đang dùng' : pick.label}
            </button>
          ) : (
            <>
              <Link className="btn btn--ghost" href={`/mau/${t.slug}`} aria-label={`Xem trước ${t.name}`}>
                Xem trước
              </Link>
              <Link className="btn" href={`/mau/${t.slug}/tao`} aria-label={`Dùng mẫu ${t.name}`}>
                Dùng mẫu
              </Link>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
