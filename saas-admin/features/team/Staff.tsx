'use client';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import Link from 'next/link';
import { useState } from 'react';
import { api, useData, useSession } from '../../lib/client';
import { CreditLimits } from '../money/ShopCredit';
import { type Me } from '../../lib/rules';
import { Button, Field } from '../../components/ui/Controls';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  type Page,
  Filters,
  Heading,
  Panel,
  StatusBadge,
  Table,
  useFilters,
  ErrorState,
  Skeleton,
} from '../../components/ui/List';
type Member = Pick<Me, 'id' | 'name' | 'email' | 'role' | 'twoFactorEnabled'> & { createdAt: string };
type Security = { require2fa: boolean; without2fa: number };
export function Staff() {
  const t = useTranslations();
  const { time } = useFormat();
  const { me } = useSession();
  const { page } = useFilters();
  const staff = useData<Page<Member>>('staff?page=' + page);
  const security = useData<Security>('security');
  const policy = security.data;
  const [action, open] = useState<'add' | 'policy' | Member>();
  const [q, search] = useState('');
  const close = () => open(undefined);
  const reload = () => {
    staff.reload();
    security.reload();
  };
  const items = staff.data?.items.filter((m) => (m.name + ' ' + m.email).toLowerCase().includes(q.toLowerCase().trim()));
  return (
    <>
      <Heading title={t('staff.title')} detail={t('staff.intro')}>
        <Button onClick={() => open('add')}>
          <Icon name="plus" />
          {t('staff.add')}
        </Button>
      </Heading>
      <Panel>
        {policy ? (
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <h2 className="mb-1 text-base font-bold">{t('staff.require')}</h2>
              <p className="text-muted">
                {me.twoFactorEnabled ? (
                  policy.require2fa ? (
                    t('staff.everyone')
                  ) : (
                    t('staff.without', { n: policy.without2fa })
                  )
                ) : (
                  <>{t.rich('staff.first', { settings: () => <Link href="/account" className="font-semibold text-primary underline">{t('shell.profile')}</Link> })}</>
                )}
              </p>
            </div>
            <button
              role="switch"
              aria-label={t('staff.require')}
              aria-checked={policy.require2fa}
              disabled={!me.twoFactorEnabled}
              className="flex min-h-11 items-center gap-3 font-semibold"
              onClick={() => open('policy')}
            >
              {policy.require2fa ? t('staff.on') : t('staff.off')}
              <span className={'flex w-12 rounded-full p-1 ' + (policy.require2fa ? 'justify-end bg-primary' : 'bg-muted')}>
                <span className="size-5 rounded-full bg-surface" />
              </span>
            </button>
          </div>
        ) : security.error ? (
          <ErrorState error={security.error} reload={security.reload} />
        ) : (
          <Skeleton />
        )}
      </Panel>
      {me.permissions.includes('money.limits') && <CreditLimits />}
      <Panel>
        <Filters search={search} placeholder={t('staff.search')}>
          <strong>
            {t('staff.members')} {staff.data && '(' + staff.data.total + ')'}
          </strong>
        </Filters>
        <Table<Member>
          {...staff}
          data={items && staff.data ? { ...staff.data, items } : undefined}
          empty={q ? t('staff.noResults') : t('staff.empty')}
          cols={[
            {
              label: t('staff.members'),
              wide: true,
              cell: (m) => (
                <>
                  <strong>{m.name || t('staff.unnamed')}</strong>
                  <div className="text-muted">{m.email}</div>
                </>
              ),
            },
            { label: t('common.role'), cell: (m) => t(`common.${m.role}`) },
            {
              label: t('staff.verification'),
              cell: (m) => (
                <StatusBadge tone={m.twoFactorEnabled ? 'success' : 'warning'}>
                  {m.twoFactorEnabled ? t('staff.enabled') : t('staff.disabled')}
                </StatusBadge>
              ),
            },
            { label: t('staff.addedOn'), cell: (m) => time(m.createdAt) },
            {
              label: t('common.action'),
              cell: (m) =>
                m.role === 'SUPER' ? (
                  <span className="text-sm text-muted">{t('staff.cli')}</span>
                ) : (
                  <Button tone="plain" className="text-danger" onClick={() => open(m)}>
                    {t('staff.remove')}
                  </Button>
                ),
            },
          ]}
        />
      </Panel>
      {action === 'add' && (
        <ConfirmDialog
          level={3}
          title={t('staff.add')}
          submit={t('staff.add')}
          close={close}
          save={async (input) => {
            await api('staff', input);
            reload();
            return t('staff.added', { email: input.email! });
          }}
        >
          <p>{t(policy?.require2fa ? 'staff.addSecure' : 'staff.addHelp')}</p>
          <Field
            label={t('staff.email')}
            name="email"
            required
            type="email"
            maxLength={254}
            placeholder={t('common.emailHint')}
          />
        </ConfirmDialog>
      )}
      {action === 'policy' && policy && (
        <ConfirmDialog
          level={3}
          title={t(policy.require2fa ? 'staff.disableQuestion' : 'staff.enableQuestion')}
          submit={policy.require2fa ? t('staff.disable') : t('staff.enable')}
          close={close}
          danger={policy.require2fa}
          save={async (input) => {
            await api('security', { ...input, require2fa: !policy.require2fa }, 'PUT');
            reload();
            return policy.require2fa ? t('staff.turnedOff') : t('staff.turnedOn');
          }}
        >
          <p>
            {policy.require2fa ? t('staff.risk') : t('staff.signOut', { n: policy.without2fa })} {t('staff.undo')}
          </p>
        </ConfirmDialog>
      )}
      {typeof action === 'object' && (
        <ConfirmDialog
          level={3}
          title={t('staff.removeQuestion')}
          submit={t('staff.removeAdmin')}
          danger
          close={close}
          save={async (input) => {
            await api('staff/' + action.id + '/remove', input);
            reload();
            return t('staff.removed', { email: action.email });
          }}
        >
          <p>{t.rich('staff.removeHelp', { email: action.email, b: (text) => <strong>{text}</strong> })}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
