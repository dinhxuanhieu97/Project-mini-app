'use client';
import { type AutoCheck, BANKS, findBank } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, Field, Label } from '../../components/ui/Controls';
import { Icon } from '../../components/ui/Icon';
import { ErrorState, Heading, Panel, Skeleton, StatusBadge } from '../../components/ui/List';
import { api, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { CopyButton } from '../../components/ui/CopyButton';
import { CopyValue, SepayGuide, type PlatformSepayStatus } from './SepayGuide';
import { useSepayRefresh } from './useSepayRefresh';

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

export function generateKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

export function BankFields({ editing, onGenerate }: { editing?: Account; onGenerate?: (key?: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [generated, set] = useState<string>();
  useEffect(() => {
    const clear = () => set(undefined);
    window.addEventListener('expired', clear);
    return () => window.removeEventListener('expired', clear);
  }, []);
  function change(key?: string) {
    set(key);
    onGenerate?.(key);
  }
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
        <div className="grid min-w-0 items-end gap-2 sm:grid-cols-[1fr_auto]">
          <Field ref={field} label={t('key')} type="password" name="webhookKey" autoComplete="new-password"
            required={!editing} maxLength={512} pattern="[!-~]+" onChange={() => change()} />
          <Button tone="soft" onClick={() => {
            const key = generateKey();
            field.current!.value = key;
            change(key);
          }}>{t('generate')}</Button>
        </div>
        {generated && <><CopyValue value={generated} /><p className="mt-1 text-sm">{t('generated')}</p></>}
        <p className="mt-1 text-sm text-muted">{t(editing ? 'keepKey' : 'secret')}</p>
      </div>
    </>
  );
}

export function BankAccounts() {
  const t = useTranslations('banks');
  const { time } = useFormat();
  const { me } = useSession();
  const { data, error, reload, refresh } = useData<{ hmacReady: boolean; serverIps?: string[]; autoCheck: AutoCheck; items: Account[]; pendingOrders: number; webhookUrl: string; sepay: PlatformSepayStatus }>('bank-accounts');
  const [action, open] = useState<Action>();
  const current = data?.items.find((a) => !a.disabledAt);
  const draft = useRef<string | undefined>(undefined);
  const [saved, setSaved] = useState<{ id: string; key: string }>();
  useEffect(() => {
    const clear = () => {
      draft.current = undefined;
      setSaved(undefined);
    };
    window.addEventListener('expired', clear);
    return () => window.removeEventListener('expired', clear);
  }, []);
  useSepayRefresh(current ? data?.sepay.state : undefined, refresh);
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
      {current && data && (
        <SepayGuide hmacReady={data.hmacReady} key={current.id} account={current} sepay={data.sepay} webhookUrl={data.webhookUrl}
          generated={saved?.id === current.id ? saved.key : undefined}>
          <AutomaticCheck serverIps={data.serverIps} check={data.autoCheck} reload={reload} disabled={!me.twoFactorEnabled} />
        </SepayGuide>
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
          close={() => { draft.current = undefined; open(undefined); }}
          save={async (input) => {
            const path = action.kind === 'add' ? 'bank-accounts' :
              'bank-accounts/' + action.account.id + (action.kind === 'disable' ? '/disable' : '');
            const body = action.kind === 'add' ? { ...input, currentId: action.currentId } : input;
            const result = await api<{ notified: boolean; accountId?: string }>(path, body, editing ? 'PUT' : 'POST');
            const { accountId } = result;
            const generated = draft.current;
            setSaved((prev) => {
              if (!accountId) return undefined;
              if (generated && generated === input.webhookKey) return { id: accountId, key: generated };
              if (!input.webhookKey && prev && prev.id === editing?.id) return { ...prev, id: accountId };
              return undefined;
            });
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
              <BankFields editing={editing} onGenerate={(key) => { draft.current = key; }} />
            </>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}

export function AutomaticCheck({ serverIps, check, reload, disabled }: { serverIps?: string[]; check: AutoCheck; reload: () => void; disabled: boolean }) {
  const ip = serverIps?.join(', ');
  const t = useTranslations('banks.auto');
  const { time } = useFormat();
  const [action, open] = useState<'enable' | 'change' | 'disable'>();
  const close = () => open(undefined);
  return (
    <div className="grid min-w-0 gap-3 border-t border-line pt-4">
      <h3 className="font-semibold">{t('title')} {!check.on && <StatusBadge tone="warning">{t('recommended')}</StatusBadge>}</h3>
      <p>{t('intro')}</p>
      {check.on && <p role="status">{check.error ? t(check.error === 'IP_BLOCKED' && ip ? 'blockedIp' : check.error, { ip: ip ?? '' }) : check.at ? t('ok', { at: time(check.at) }) : t('waiting')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button tone="soft" disabled={disabled} onClick={() => open(check.on ? 'change' : 'enable')}>{t(check.on ? 'change' : 'enable')}</Button>
        {check.on && <Button tone="plain" disabled={disabled} onClick={() => open('disable')}>{t('disable')}</Button>}
      </div>
      {action && <ConfirmDialog title={t('title')} submit={t(action)} level={3} kind="own" close={close} danger={action === 'disable'}
        save={async input => {
          await api('bank-accounts/sepay-api', input, action === 'disable' ? 'DELETE' : 'PUT');
          reload();
          return t('saved');
        }}>
        {action === 'disable' ? <p>{t('stop')}</p> : <>
          <ol className="list-decimal space-y-1 pl-5 [overflow-wrap:anywhere]">
            <li>{t('visit')}</li>
            <li>{t('company')}</li>
            <li>{t('access')}</li>
            <li>{t('addApi')}</li>
            <li>{t('active')}</li>
            {ip && <li>{t('allowIp', { ip })} <CopyButton value={ip} /></li>}
            <li>{t('add')}</li>
            <li>{t('copyToken')}</li>
          </ol>
          <strong>{t('different')}</strong>
          <p>{t('scope')}</p>
          <Field name="token" type="password" autoComplete="off" label={t('token')} required maxLength={2048} />
        </>}
      </ConfirmDialog>}
    </div>
  );
}
