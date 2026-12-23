'use client';
import Link from 'next/link';
import { useTranslations } from 'use-intl';

export default function NotFound() {
  const t = useTranslations('templates');
  return (
    <div className="g-empty">
      <span>{t('missing')}</span>
      <Link className="btn btn--ghost" href="/kho-mau">
        {t('seeAll')}
      </Link>
    </div>
  );
}
