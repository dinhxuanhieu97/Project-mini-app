'use client';
import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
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

/** Bắt đầu vẽ điện thoại khi thẻ còn cách màn hình chừng này, để cuộn tới là đã có ảnh. */
const NEAR_SCREEN = '400px 0px';

/** Hiệu ứng thẻ (nền, rê chuột hiện nút) nằm ở `HoverActionCard`; ở đây chỉ ghép nội dung của mẫu.
 * Kho có hàng chục mẫu, mỗi mẫu nhiều ảnh: thẻ ngoài màn hình chưa tải ảnh nào (S412). `eager`: vẽ ngay từ máy chủ, cho hàng đầu. */
export function TemplateCard({ template, pick, eager = false }: { template: TemplateView; pick?: PickAction; eager?: boolean }) {
  const t = useTranslations('templates.card');
  const { name, industry, summary } = useTemplateText()(template);
  const page = `/kho-mau/${template.slug}`;
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(eager);

  useEffect(() => {
    if (near || !host.current) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: NEAR_SCREEN });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [near]);

  return (
    <HoverActionCard
      linkAs={Link}
      title={name}
      summary={summary}
      badge={industry}
      backdropUrl={near ? templateScene(template) : undefined}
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
      <div ref={host}>
        <PhonePreview template={template} width={230} fit="host" framed firstScreen empty={!near} />
      </div>
    </HoverActionCard>
  );
}
