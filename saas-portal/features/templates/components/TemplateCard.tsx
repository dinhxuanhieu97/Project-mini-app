'use client';
import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { HoverActionCard } from '@saas/ui';
import { templateScene } from '../lib/templates';
import { PhonePreview } from './TemplatePhone';
import { useTemplateText } from './useTemplateText';

/** Chế độ chọn mẫu cho cửa hàng đang có: thẻ chỉ có một nút, không tạo cửa hàng mới. */
export interface PickAction {
  label: string;
  onPick: () => void;
  /** Mẫu cửa hàng đang dùng. */
  current?: boolean;
}

/** Hiệu ứng thẻ (nền, rê chuột hiện nút) nằm ở `HoverActionCard`; ở đây chỉ ghép nội dung của mẫu. */
export function TemplateCard({ template, pick }: { template: TemplateView; pick?: PickAction }) {
  const t = useTranslations('templates.card');
  const { name, industry, summary } = useTemplateText()(template);
  const page = `/kho-mau/${template.slug}`;
  return (
    <HoverActionCard
      linkAs={Link}
      title={name}
      summary={summary}
      badge={industry}
      backdropUrl={templateScene(template)}
      tone={{ primary: template.config.theme.primaryColor, background: template.config.theme.backgroundColor }}
      cover={pick ? { label: t('pick', { action: pick.label, name }), onClick: pick.onPick } : { label: t('previewOf', { name }), href: page }}
      actions={
        pick ? (
          <button type="button" className="btn" onClick={pick.onPick} aria-label={t(pick.current ? 'pickCurrent' : 'pick', { action: pick.label, name })}>
            {pick.current ? t('current') : pick.label}
          </button>
        ) : (
          <>
            <Link className="btn" href={`${page}/tao`} aria-label={t('useOf', { name })}>
              {t('use')}
            </Link>
            <Link className="btn btn--ghost" href={page} aria-label={t('previewOf', { name })}>
              {t('preview')}
            </Link>
          </>
        )
      }
    >
      <PhonePreview template={template} width={230} fit="host" framed />
    </HoverActionCard>
  );
}
