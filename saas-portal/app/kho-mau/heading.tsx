'use client';
import { useTranslations } from 'use-intl';

export function Heading() {
  const t = useTranslations('templates');
  return (
    <div>
      <h1>{t('heading')}</h1>
      <p className="g-lead">{t('lead')}</p>
    </div>
  );
}
