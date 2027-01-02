'use client';
import { findBank } from '@saas/schema';
import { useTranslations } from 'use-intl';
import { CopyButton } from '../../components/ui/CopyButton';
import { Panel, StatusBadge } from '../../components/ui/List';
import { useFormat } from '../../lib/i18n/provider';
import labels from '../../messages/vi/sepay-labels.json';

export type PlatformSepayStatus =
  | { state: 'waiting' }
  | { state: 'ok'; at: string }
  | { state: 'error'; at: string; error: 'NEED_NEW_KEY' | 'BAD_KEY' | 'BAD_DATA' | 'OTHER_ACCOUNT' | 'OLD_KEY' };

export function CopyValue({ value }: { value: string }) {
  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 rounded-control bg-canvas p-2">
      <code className="min-w-0 flex-1 basis-48 select-all text-sm [overflow-wrap:anywhere]">{value}</code>
      <CopyButton key={value} value={value} />
    </div>
  );
}

export function SepayGuide({ hmacReady, account, sepay, webhookUrl, generated, children }: {
  hmacReady: boolean;
  account: { bankCode: string; vaNumber: string | null };
  sepay: PlatformSepayStatus;
  webhookUrl: string;
  generated?: string;
  children?: React.ReactNode;
}) {
  const t = useTranslations('banks.guide');
  const { time } = useFormat();
  const notice = findBank(account.bankCode)?.notice;
  const { state } = sepay;
  return (
    <Panel title={t('title')}>
      <div className="grid min-w-0 gap-3 pt-3 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={state === 'ok' ? 'success' : state === 'error' ? 'danger' : 'warning'}>{t(state)}</StatusBadge>
          <p className="text-sm text-muted">
            {state === 'waiting' ? t('start') : t(state === 'error' ? sepay.error : 'received', { at: time(sepay.at) })}
          </p>
        </div>
        {notice === 'none' ? <p className="text-warning">{t('none')}</p> : (
          <>
            {notice === 'va' && !account.vaNumber && <p className="text-warning">{t('va')}</p>}
            <details open={state !== 'ok' || !!generated}>
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-primary">{t('steps')}</summary>
              <ol className="list-decimal space-y-3 pl-5">
                <li>{t('link')}</li>
                <li>{t('url', { label: labels.url })}<CopyValue value={webhookUrl} /></li>
                <li>{t('choose')}</li>
                <li>{hmacReady ? t('hmac') : <>{t('auth')} <span className="text-muted">{t('upgrade')}</span></>}{generated ? <CopyValue value={generated} /> : <p className="text-muted">{t('lost')}</p>}</li>
                <li>{t('verify', { label: labels.verify })}</li>
                <li>{t('code', { label: labels.code })}</li>
                <li>{t('retry', { label: labels.retry })}</li>
                <li>{t('test')}</li>
              </ol>
            </details>
          </>
        )}
        {children}
      </div>
    </Panel>
  );
}
