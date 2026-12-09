'use client';
import type { TemplateView } from '@saas/schema';
import { useState } from 'react';
import { filterTemplates, industries } from '../lib/templates';
import { TemplateCard } from './TemplateCard';

export function Gallery({ templates }: { templates: TemplateView[] }) {
  const [query, setQuery] = useState('');
  const [industry, setIndustry] = useState<string | null>(null);
  const shown = filterTemplates(templates, query, industry);

  return (
    <>
      <div className="g-filters">
        <input className="g-search" type="search" aria-label="Tìm mẫu" placeholder="Tìm theo ngành hoặc tên mẫu" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="g-chips" role="group" aria-label="Ngành">
          {[null, ...industries(templates)].map((i) => (
            <button key={i ?? ''} type="button" className="g-chip" aria-pressed={industry === i} onClick={() => setIndustry(i)}>
              {i ?? 'Tất cả'}
            </button>
          ))}
        </div>
      </div>
      {shown.length ? (
        <div className="g-grid">
          {shown.map((t) => (
            <TemplateCard key={t.slug} template={t} />
          ))}
        </div>
      ) : (
        <div className="g-empty" role="status">
          <span>{query.trim() ? `Chưa có mẫu phù hợp với “${query.trim()}”. Thử từ khóa hoặc ngành khác.` : 'Chưa có mẫu phù hợp. Thử ngành khác.'}</span>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setQuery('');
              setIndustry(null);
            }}
          >
            Xem tất cả mẫu
          </button>
        </div>
      )}
    </>
  );
}
