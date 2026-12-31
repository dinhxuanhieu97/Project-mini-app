'use client';
import { FEATURES, type FeatureDecisions, type FeatureKey, type PlatformFeatures } from '@saas/schema';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, Field } from '../../components/ui/Controls';
import { ErrorState, Panel, Skeleton, StatusBadge } from '../../components/ui/List';
import { api, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';

type Change = { key: FeatureKey; enabled: boolean | null };
type Props = { target: 'shops' | 'users'; id: string; name: string; readOnly?: boolean; changed?: () => void };

export function Features({ target, id, name, readOnly, changed }: Props) {
  const t = useTranslations('customers.features');
  const { time } = useFormat();
  const { me } = useSession();
  const path = target + '/' + id + '/features';
  const { data, error, reload } = useData<PlatformFeatures>(path);
  const last = useRef<PlatformFeatures>(undefined);
  useEffect(() => { if (data) last.current = data; }, [data]);
  const view = data ?? last.current;
  const [change, open] = useState<Change>();
  const member = target === 'users';
  const canChange = !readOnly && me.permissions.includes('plans.grant');
  const action = (value: boolean | null) => t(value === null ? 'clear' : value ? 'enable' : 'disable');
  // Mặc định và theo gói thì không có hạn, khỏi ghi.
  const reason = (d: FeatureDecisions[FeatureKey], source: string = t(d.source)) =>
    [source, ...(d.expiresAt ? [t('until', { time: time(d.expiresAt) })] : d.source === 'shop' || d.source === 'user' ? [t('forever')] : [])].join(' · ');
  const describe = (d: FeatureDecisions[FeatureKey]) =>
    [t(d.enabled ? 'on' : 'off'), reason(d)].join(' · ');
  const affected = view?.shops.map(s => s.name).join(', ');
  return (
    <Panel>
      <div className="grid min-w-0 gap-2 p-5">
        <h2 className="text-lg font-bold">{t('title')}</h2>
        {error && <ErrorState error={error} reload={reload} />}
        {!view && !error && <Skeleton />}
        {view && member && <p className="break-words text-muted">{affected ? t('shops', { names: affected }) : t('empty')}</p>}
        {view && (Object.keys(FEATURES) as FeatureKey[]).map(key => {
          const d = view.features[key];
          if (!d) return null; // API cũ chưa có tính năng này.
          const own = d.source === (member ? 'user' : 'shop');
          return (
            <section key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-line py-3">
              <div className="grid min-w-0 gap-1 break-words">
                <h3 className="font-semibold">{t(key)}</h3>
                {member && !own ? <p className="text-muted">{t('inherit')}</p> : (
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={d.enabled ? 'success' : 'warning'}>{t(d.enabled ? 'on' : 'off')}</StatusBadge>
                    <span className="text-muted">{reason(d, t(own ? 'shop' : d.source))}</span>
                  </div>
                )}
                {/* Một cửa hàng thì tên đã nằm ở đầu thẻ, không lặp ở từng dòng. */}
                {view.shops.map(s => <p key={s.id} className="text-sm">{view.shops.length > 1 ? s.name : t('result')} · {describe(s.features[key])}</p>)}
              </div>
              {canChange && (
                <div className="flex flex-wrap gap-2">
                  {[true, false, null].map(enabled => (
                    <Button key={String(enabled)} tone="plain" disabled={!data || (enabled === null && !own)}
                      aria-label={action(enabled) + ' · ' + t(key)} onClick={() => open({ key, enabled })}>
                      {action(enabled)}
                    </Button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {view && change && (
        <ConfirmDialog level={2} title={action(change.enabled) + ' · ' + t(change.key)} submit={action(change.enabled)}
          reasonHint={t('reason')} close={() => open(undefined)} danger={change.enabled === false}
          save={async ({ reason, password, expiresAt }) => {
            await api(path + '/' + change.key, {
              enabled: change.enabled, reason, password,
              ...(expiresAt ? { expiresAt: new Date(expiresAt + ':00+07:00').toISOString() } : {}),
            }, 'PUT');
            reload();
            changed?.();
            return t('saved', { feature: t(change.key) });
          }}>
          <strong className="break-all">{name}</strong>
          {member && <p>{affected ? t('shops', { names: affected }) : t('empty')}</p>}
          <p>{member && view.features[change.key].source !== 'user' ? t('inherit') : describe(view.features[change.key])} → {action(change.enabled)}</p>
          <p>{t(change.enabled === null ? 'undoClear' : 'undo')}</p>
          {change.enabled !== null && <Field name="expiresAt" label={t('expiry')} type="datetime-local" />}
        </ConfirmDialog>
      )}
    </Panel>
  );
}
