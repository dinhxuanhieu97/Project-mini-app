'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, ErrorBox } from '../../components/ui/Controls';
import { Icon } from '../../components/ui/Icon';
import { ErrorState, Panel, StatusBadge } from '../../components/ui/List';
import { api, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { readDevice } from './device';

type Device = { id: string; scope: 'portal' | 'admin'; userAgent: string | null; lastActiveAt: string; current: boolean };

export function Devices({ version }: { version: number }) {
  const t = useTranslations();
  const { ago } = useFormat();
  const { done } = useSession();
  const { data, error, reload } = useData<{ items: Device[] }>('account/sessions', version);
  const [busy, setBusy] = useState(''),
    [failed, fail] = useState(''),
    [asking, ask] = useState(false);
  const others = data ? data.items.filter((d) => !d.current).length : 0;

  function nameOf(d: Device) {
    const { browser, os } = readDevice(d.userAgent);
    return browser && os ? t('account.device', { browser, os }) : (browser ?? os ?? t('account.unknown'));
  }
  function activity(d: Device) {
    if (d.current) return t('account.now');
    const when = ago(d.lastActiveAt);
    return when ? t('account.active', { when }) : t('account.recent');
  }
  async function signOut(d: Device) {
    fail('');
    setBusy(d.id);
    try {
      await api(`account/sessions/${d.id}/revoke`, {});
      done(t('account.signedOut', { device: nameOf(d) }));
      reload();
    } catch (err) {
      fail((err as Error).message);
    }
    setBusy('');
  }
  return (
    <Panel title={t('account.devices')} detail={t('account.devicesHint')}>
      {error ? (
        <ErrorState error={new Error(t('account.devicesFailed'))} reload={reload} />
      ) : !data ? (
        <div role="status" aria-label={t('common.loading')} className="mt-4 grid animate-pulse gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-control bg-canvas" />
          ))}
        </div>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {data.items.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-control bg-canvas text-muted">
                  <Icon name={readDevice(d.userAgent).phone ? 'phone' : 'pc'} />
                </span>
                <div className="min-w-0 grow">
                  <div className="font-semibold">{nameOf(d)}</div>
                  <div className="text-muted">
                    {d.scope === 'admin' ? t('account.admin') : 'Portal'} · {activity(d)}
                  </div>
                </div>
                {d.current ? (
                  <StatusBadge tone="success">{t('account.this')}</StatusBadge>
                ) : (
                  <Button
                    tone="plain"
                    className="shrink-0"
                    disabled={!!busy}
                    aria-label={t('account.signOutThat', { device: nameOf(d) })}
                    onClick={() => signOut(d)}
                  >
                    {t('common.logout')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {failed && <ErrorBox>{failed}</ErrorBox>}
          {others > 0 && (
            <div className="flex justify-end border-t border-line pt-4">
              <Button tone="plain" disabled={!!busy} onClick={() => ask(true)}>
                {t('account.others', { n: others })}
              </Button>
            </div>
          )}
        </>
      )}
      {asking && (
        <ConfirmDialog
          level={1}
          kind="own"
          title={t('account.othersTitle')}
          submit={t('account.others', { n: others })}
          close={() => ask(false)}
          save={async () => {
            await api('account/sessions/revoke-others', {});
            reload();
            return t('account.othersDone');
          }}
        >
          <p>{t('account.othersNote', { n: others })}</p>
        </ConfirmDialog>
      )}
    </Panel>
  );
}
