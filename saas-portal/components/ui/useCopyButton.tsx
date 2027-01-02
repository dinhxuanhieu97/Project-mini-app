'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

export function useCopyButton() {
  const t = useTranslations('wallet.topup');
  const [copied, setCopied] = useState<string>();

  return (label: string, value: string) => (
    <button
      type="button"
      className="btn btn--link"
      aria-label={t('copyWhat', { what: label.toLowerCase() })}
      onClick={() => void navigator.clipboard?.writeText(value).then(() => setCopied(label), () => undefined)}
    >
      {copied === label ? t('copied') : t('copy')}
    </button>
  );
}
