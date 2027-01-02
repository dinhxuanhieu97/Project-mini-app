'use client';
import { BANKS, findBank } from '@saas/schema';
import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, Field, Label } from '../../components/ui/Controls';
import { Icon } from '../../components/ui/Icon';
import { ErrorState, Heading, Panel, Skeleton, StatusBadge } from '../../components/ui/List';
import { api, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';

type Account = {
  id: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  vaNumber: string | null;
  disabledAt: string | null;
};
type Action = { kind: 'add'; currentId: string | null } | { kind: 'edit' | 'disable'; account: Account };

function Details({ account }: { account: Account }) {
  const t = useTranslations('banks');
  return (
    <dl className="grid min-w-0 gap-3 [overflow-wrap:anywhere] sm:grid-cols-2 lg:grid-cols-4">
      {([
        ['bank', account.bankCode], ['number', account.accountNumber],
        ['name', account.accountName], ['va', account.vaNumber],
      ] as const).map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted">{t(label)}</dt>
          <dd className="font-semibold tabular-nums">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BankFields({ editing }: { editing?: Account }) {
  const t = useTranslations('banks');
  return (
    <>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <Label title={t('bank')}>
          <select name="bankCode" autoComplete="off" required defaultValue={findBank(editing?.bankCode ?? '')?.code ?? ''}>
            <option value="" disabled>{t('choose')}</option>
            {BANKS.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </Label>
        <Field label={t('number')} name="accountNumber" autoComplete="off" required pattern="[0-9A-Za-z]{4,30}" maxLength={30} defaultValue={editing?.accountNumber} />
        <Field label={t('name')} name="accountName" autoComplete="off" required maxLength={120} defaultValue={editing?.accountName} />
        <Field label={t('optionalVa')} name="vaNumber" autoComplete="off" pattern="[0-9A-Za-z]{4,30}" maxLength={30} defaultValue={editing?.vaNumber ?? ''} />
      </div>
      <div>
        <Field label={t('key')} type="password" name="webhookKey" autoComplete="new-password" required={!editing} maxLength={512} pattern="[!-~]+" />
        <p className="mt-1 text-sm text-muted">{t(editing ? 'keepKey' : 'secret')}</p>
      </div>
    </>
  );
}

export function BankAccounts() {
  const t = useTranslations('banks');
  const { time } = useFormat();
  const { me } = useSession();
  const { data, error, reload } = useData<{ items: Account[]; pendingOrders: number }>('bank-accounts');
  const [action, open] = useState<Action>();
  const current = data?.items.find((a) => !a.disabledAt);
  const history = data?.items.filter((a) => a.disabledAt);
  const editing = action?.kind === 'edit' ? action.account : undefined;
  return (
    <>
      <Heading title={t('title')} detail={t('intro')}>
        <Button disabled={!data || !me.twoFactorEnabled} onClick={() => open({ kind: 'add', currentId: current?.id ?? null })}>
          <Icon name="plus" />{t('add')}
        </Button>
      </Heading>
      {!me.twoFactorEnabled && (
        <p className="text-warning">
          {t('needOtp')} <Link href="/account" className="font-semibold underline">{t('setup')}</Link>
        </p>
      )}
      {error ? <ErrorState error={error} reload={reload} /> : !data ? <Skeleton /> : (
        <Panel>
          <div className="grid min-w-0 gap-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge tone={current ? 'success' : 'warning'}>{t(current ? 'active' : 'off')}</StatusBadge>
              {current?.id === 'env' && <span className="text-sm text-muted">{t('env')}</span>}
            </div>
            {current ? (
              <>
                <Details account={current} />
                <div className="flex flex-wrap gap-2 border-t border-line pt-4">
                  <Button tone="soft" disabled={!me.twoFactorEnabled} onClick={() => open({ kind: 'edit', account: current })}>{t('edit')}</Button>
                  <Button tone="plain" className="text-danger" disabled={!me.twoFactorEnabled} onClick={() => open({ kind: 'disable', account: current })}>{t('disable')}</Button>
                </div>
              </>
            ) : <p className="text-muted">{t('empty')}</p>}
          </div>
        </Panel>
      )}
      {!!history?.length && (
        <Panel title={t('history')}>
          <ul className="divide-y divide-line">
            {history.map((account) => (
              <li key={account.id} className="grid min-w-0 gap-2 py-4">
                <p className="text-sm text-muted">{t('disabledAt')} · {time(account.disabledAt!)}</p>
                <Details account={account} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {action && (
        <ConfirmDialog
          level={3}
          title={t(action.kind)}
          submit={t(action.kind)}
          danger={action.kind === 'disable'}
          disabled={!me.twoFactorEnabled}
          close={() => open(undefined)}
          save={async (input) => {
            const path = action.kind === 'add' ? 'bank-accounts' :
              'bank-accounts/' + action.account.id + (action.kind === 'disable' ? '/disable' : '');
            const body = action.kind === 'add' ? { ...input, currentId: action.currentId } : input;
            const result = await api<{ notified: boolean }>(path, body, editing ? 'PUT' : 'POST');
            reload();
            return t(result.notified ? 'saved' : 'mailFailed');
          }}
        >
          {!!data?.pendingOrders && <p className="text-warning">{t('pending', { count: data.pendingOrders })}</p>}
          {action.kind === 'disable' ? (
            <>
              <Details account={action.account} />
              <p className="text-danger">{t('stopWarning')}</p>
            </>
          ) : (
            <>
              <p>{t(action.kind === 'add' && current ? 'replace' : 'immediate')}</p>
              <BankFields editing={editing} />
            </>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
