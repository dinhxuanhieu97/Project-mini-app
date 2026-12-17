import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { HoverActionCard } from '../../../components/ui/HoverActionCard';
import { PhonePreview } from './TemplatePhone';

/** Chế độ chọn mẫu cho cửa hàng đang có: thẻ chỉ có một nút, không tạo cửa hàng mới. */
export interface PickAction {
  label: string;
  onPick: () => void;
  /** Mẫu cửa hàng đang dùng. */
  current?: boolean;
}

/** Hiệu ứng thẻ (nền, rê chuột hiện nút) nằm ở `HoverActionCard`; ở đây chỉ ghép nội dung của mẫu. */
export function TemplateCard({ template: t, pick }: { template: TemplateView; pick?: PickAction }) {
  return (
    <HoverActionCard
      title={t.name}
      summary={t.summary}
      badge={t.industry}
      backdropUrl={t.content.banners[0]?.imageUrl}
      tone={{ primary: t.config.theme.primaryColor, background: t.config.theme.backgroundColor }}
      cover={pick ? { label: `${pick.label}: ${t.name}`, onClick: pick.onPick } : { label: `Xem trước ${t.name}`, href: `/kho-mau/${t.slug}` }}
      actions={
        pick ? (
          <button type="button" className="btn" onClick={pick.onPick} aria-label={`${pick.label}: ${t.name}${pick.current ? ' (đang dùng)' : ''}`}>
            {pick.current ? 'Đang dùng' : pick.label}
          </button>
        ) : (
          <>
            <Link className="btn" href={`/kho-mau/${t.slug}/tao`} aria-label={`Dùng mẫu ${t.name}`}>
              Dùng mẫu
            </Link>
            <Link className="btn btn--ghost" href={`/kho-mau/${t.slug}`} aria-label={`Xem trước ${t.name}`}>
              Xem trước
            </Link>
          </>
        )
      }
    >
      <div className="g-device">
        <PhonePreview template={t} width={230} fit="host" />
      </div>
    </HoverActionCard>
  );
}
