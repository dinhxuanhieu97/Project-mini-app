'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from './Controls';
import { Icon } from './Icon';

export function CopyButton({ value, codes = false }: { value: string; codes?: boolean }) {
  const t = useTranslations();
  const [copied, set] = useState<boolean>();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" aria-live="polite">
      <Button tone="plain" onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set(true);
        } catch {
          set(false);
        }
      }}>
        {copied && <Icon name="check" />}
        {copied ? t('account.copied') : t(codes ? 'account.copy' : 'banks.copy')}
      </Button>
      {copied === false && <span className="text-danger">{t(codes ? 'account.copyFailed' : 'banks.copyFailed')}</span>}
    </div>
  );
}
