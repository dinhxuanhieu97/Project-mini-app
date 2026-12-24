'use client';
import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { HoverActionCard } from '@saas/ui';
import { useInShell } from '../../../components/layout/Shell';
import { templateScene } from '../lib/templates';
import { PhonePreview } from './TemplatePhone';
import { useTemplateText } from './useTemplateText';

/** Bắt đầu vẽ điện thoại khi thẻ còn cách màn hình chừng này, để cuộn tới là đã có ảnh. */
const NEAR_SCREEN = '400px 0px';

/** Hiệu ứng thẻ (nền, rê chuột hiện nút) nằm ở `HoverActionCard`; ở đây chỉ ghép nội dung của mẫu.
 * Kho có hàng chục mẫu, mỗi mẫu nhiều ảnh: thẻ ngoài màn hình chưa tải ảnh nào (S412). `eager`: vẽ ngay từ máy chủ, cho hàng đầu. */
export function TemplateCard({ template, eager = false }: { template: TemplateView; eager?: boolean }) {
  const t = useTranslations('templates.card');
  const { name, industry, summary } = useTemplateText()(template);
  const page = `/kho-mau/${template.slug}`;
  const hasShop = useInShell();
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
      cover={{ label: t('previewOf', { name }), href: page }}
      actions={
        // Đã có cửa hàng thì chọn cách dùng ở trang xem trước, nên thẻ chỉ cần một nút.
        hasShop ? (
          <Link className="btn" href={page} aria-label={t('previewOf', { name })}>
            {t('preview')}
          </Link>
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
