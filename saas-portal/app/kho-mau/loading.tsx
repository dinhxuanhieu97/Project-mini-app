'use client';
import { useTranslations } from 'use-intl';
import { Heading } from './heading';

export default function Loading() {
  const t = useTranslations('templates');
  return (
    <>
      <Heading />
      <div className="g-grid" aria-busy="true" aria-label={t('loadingAll')}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="g-skel" style={{ height: 520 }} />
        ))}
      </div>
    </>
  );
}
