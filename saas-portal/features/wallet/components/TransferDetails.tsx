'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import type { TopupInfo } from '../lib/wallet';

/** Số tài khoản, số tiền, nội dung chuyển khoản, kèm nút chép. Dùng ở Ví và ở hộp mua tiện ích. */
export function TransferDetails({ info, amount }: { info: TopupInfo; amount?: number }) {
  const t = useTranslations('wallet.topup');
  const format = useFormat();
  const [copied, setCopied] = useState<string>();

  const copy = (label: string, value: string) => (
    <button
      type="button"
      className="btn btn--link"
      aria-label={t('copyWhat', { what: label.toLowerCase() })}
      onClick={() => void navigator.clipboard?.writeText(value).then(() => setCopied(label), () => undefined)}
    >
      {copied === label ? t('copied') : t('copy')}
    </button>
  );
  return (
    <dl className="topup__info">
      <dt>{t('bank')}</dt>
      <dd>{info.bankCode}</dd>
      <dt>{t('account')}</dt>
      <dd>
        <strong>{info.accountNumber}</strong>
        {copy(t('account'), info.accountNumber)}
      </dd>
      <dt>{t('holder')}</dt>
      <dd>{info.accountName}</dd>
      {amount !== undefined && (
        <>
          <dt>{t('sum')}</dt>
          <dd>
            <strong>{format.vnd(amount)}</strong>
            {copy(t('sum'), String(amount))}
          </dd>
        </>
      )}
      <dt>{t('content')}</dt>
      <dd>
        <strong className="topup__code">{info.content}</strong>
        {copy(t('content'), info.content)}
      </dd>
    </dl>
  );
}
