'use client';
import type { TemplateView } from '@saas/schema';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { filterTemplates, industries } from '../lib/templates';
import { useTemplateText } from './useTemplateText';
import { TemplateCard, type PickAction } from './TemplateCard';

/** Số thẻ vẽ sẵn từ máy chủ, đủ hàng đầu ở màn rộng nhất. */
const FIRST_ROW = 4;

/** Danh sách mẫu có tìm kiếm và lọc ngành. Dùng chung cho Kho mẫu và bước chọn mẫu mới của cửa hàng đang có (`pick`). */
export function Gallery({ templates, pick }: { templates: TemplateView[]; pick?: (t: TemplateView) => PickAction }) {
  const t = useTranslations('templates');
  const textOf = useTemplateText();
  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState<string | null>(null);
  const shown = filterTemplates(templates, query, industry, textOf);

  /** Tên ngành để hiện; lọc vẫn theo tên API trả. */
  const industryName = (i: string) => textOf(templates.find((x) => x.industry === i)!).industry;

  return (
    <>
      <div className="g-filters">
        <input className="g-search" type="search" aria-label={t('search')} placeholder={t('searchHint')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="g-chips" role="group" aria-label={t('industries')}>
          {[null, ...industries(templates)].map((i) => (
            <button key={i ?? ''} type="button" className="g-chip" aria-pressed={industry === i} onClick={() => setIndustry(i)}>
              {i === null ? t('all') : industryName(i)}
            </button>
          ))}
        </div>
      </div>
      {shown.length ? (
        <div className="g-grid">
          {shown.map((x, i) => (
            <TemplateCard key={x.slug} template={x} pick={pick?.(x)} eager={i < FIRST_ROW} />
          ))}
        </div>
      ) : (
        <div className="g-empty" role="status">
          <span>{query.trim() ? t('noMatchQuery', { query: query.trim() }) : t('noMatch')}</span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setQuery('');
              setIndustry(null);
            }}
          >
            {t('seeAll')}
          </button>
        </div>
      )}
    </>
  );
}
