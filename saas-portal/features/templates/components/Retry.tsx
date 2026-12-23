'use client';
import { useTranslations } from 'use-intl';

export function LoadError({ message }: { message: string }) {
  const t = useTranslations('common');
  return (
    <div className="alert alert--error" role="alert">
      {message}{' '}
      <button type="button" className="btn btn--link" onClick={() => window.location.reload()}>
        {t('retry')}
      </button>
    </div>
  );
}
