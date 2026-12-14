import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { PhonePreview } from './TemplatePhone';

export function TemplateCard({ template: t }: { template: TemplateView }) {
  return (
    <article className="g-card">
      <div className="g-shot">
        <PhonePreview template={t} width={230} fit="host" />
        <Link className="g-cover" href={`/mau/${t.slug}`} aria-label={`Xem trước ${t.name}`} tabIndex={-1} />
        {/* Chỉ hiện khi rê chuột hoặc đang chọn bằng bàn phím; trên cảm ứng, mô tả nằm ở trang Xem trước. */}
        <div className="g-about">
          <span className="g-ind">{t.industry}</span>
          <h2>{t.name}</h2>
          <p className="g-sum">{t.summary}</p>
        </div>
      </div>
      <div className="g-meta">
        <div className="g-btns">
          <Link className="btn btn--ghost" href={`/mau/${t.slug}`} aria-label={`Xem trước ${t.name}`}>
            Xem trước
          </Link>
          <Link className="btn" href={`/mau/${t.slug}/tao`} aria-label={`Dùng mẫu ${t.name}`}>
            Dùng mẫu
          </Link>
        </div>
      </div>
    </article>
  );
}
