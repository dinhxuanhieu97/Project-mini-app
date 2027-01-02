'use client';
import { useTranslations, useLocale } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import { useEffect, useState } from 'react';
import { api, useSession } from '../../lib/client';
import { Button, Field, Label, ErrorBox } from '../../components/ui/Controls';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Heading, StatusBadge } from '../../components/ui/List';
import { codesIn, normalizeCode, type PlatformTopup as Tx } from './platform';
import { MoneyList } from './List';
type Wallet = { topupCode: string; merchantName: string };
function Resolve({ t, reload, close }: { t: Tx; reload: () => void; close: () => void }) {
  const text = useTranslations();
  const { time, number, vnd } = useFormat();
  const locale = useLocale();
  const codes = codesIn(t.content);
  const [mode, choose] = useState('assign'),
    [code, set] = useState(codes.length === 1 ? codes[0]! : '');
  const [shop, found] = useState<Wallet>(),
    [error, fail] = useState('');
  const normalized = normalizeCode(code),
    assign = mode === 'assign';
  useEffect(() => {
    found(undefined);
    fail('');
    if (!assign || !normalized) return;
    let active = true;
    const timer = setTimeout(
      () =>
        api<Wallet>('wallets/' + normalized).then(
          (w) => {
            if (active) found(w);
          },
          (e) => {
            if (active) fail(e.message);
          },
        ),
      300,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [normalized, assign, locale]);
  const ready = shop && shop.topupCode === normalized;
  const amount = vnd(t.amount);
  const submit =
    assign && ready
      ? text('topups.addShop', { amount, name: shop.merchantName })
      : text(assign ? 'topups.add' : mode === 'REFUNDED' ? 'topups.refund' : 'topups.ignore', { amount });
  return (
    <ConfirmDialog
      level={2}
      kind="note"
      title={text('topups.resolve')}
      submit={submit}
      disabled={assign && !ready}
      close={close}
      save={async (input) => {
        const url = 'topups/' + t.id + '/';
        if (assign) {
          if (!ready) throw Error(text('topups.check'));
          const r = await api<{ merchantName: string; balance: number }>(url + 'assign', { ...input, code: shop.topupCode });
          reload();
          return text('topups.added', { amount, name: r.merchantName, balance: number(r.balance) });
        }
        await api(url + 'close', { ...input, resolution: mode });
        reload();
        return text('topups.closed', { amount, result: text(mode === 'REFUNDED' ? 'topups.REFUNDED' : 'topups.IGNORED') });
      }}
    >
      <div className="rounded-control bg-canvas p-3">
        <strong>{vnd(t.amount)}</strong> · {time(t.transactionAt)}
        <p>{t.content || text('topups.blank')}</p>
        {t.referenceCode}
      </div>
      <Label title={text('topups.method')}>
        <select value={mode} onChange={(e) => choose(e.target.value)}>
          <option value="assign">{text('topups.assign')}</option>
          <option value="REFUNDED">{text('topups.refunded')}</option>
          <option value="IGNORED">{text('topups.ignoreOption')}</option>
        </select>
      </Label>
      {assign ? (
        <>
          <Field
            label={text('topups.code')}
            required
            value={code}
            onChange={(e) => set(e.target.value)}
            placeholder={text('topups.example')}
          />
          {codes.length > 1 && <p>{text('topups.codes', { n: codes.length, list: codes.join(', ') })}</p>}
          {error ? (
            <ErrorBox>{error}</ErrorBox>
          ) : (
            <div role="status">
              {ready ? (
                <strong className="text-success">
                  {shop.merchantName} · +{number(Math.floor(t.amount / 1000))} Credit
                </strong>
              ) : normalized ? (
                text('topups.lookup')
              ) : (
                text('topups.enter')
              )}
            </div>
          )}
          <p>{text('topups.warning')}</p>
        </>
      ) : (
        <p>{text('topups.closeWarning')}</p>
      )}
    </ConfirmDialog>
  );
}
export function Topups() {
  const text = useTranslations();
  const { time, vnd } = useFormat();
  const { me } = useSession();
  const [selected, select] = useState<{ t: Tx; reload: () => void }>();
  return (
    <>
      <Heading title={text('topups.title')} detail={text('topups.intro')} />
      <MoneyList<Tx>
        resource="topups"
        tabs={[
          ['open', text('topups.open')],
          ['done', text('topups.done')],
        ]}
        match={(t) => [t.content, t.referenceCode, t.accountNumber, t.amount, t.merchantName, t.note, t.resolvedBy].join(' ')}
        placeholder={text('topups.find')}
        empty={text('topups.empty')}
        cols={(reload) => [
          {
            label: text('topups.transaction'),
            cell: (t) => (
              <>
                <strong>{time(t.transactionAt)}</strong>
                {t.backfilled && <small className="block text-primary">{text('banks.auto.recovered')}</small>}
                <p className="text-muted">{t.referenceCode || text('topups.noRef')}</p>
              </>
            ),
          },
          {
            label: text('topups.content'),
            cell: (t) => (
              <>
                {t.content || text('topups.blank')}
                <p className="text-muted">{text('topups.account', { account: t.accountNumber })}</p>
              </>
            ),
          },
          { label: text('topups.amount'), right: true, cell: (t) => <strong>{vnd(t.amount)}</strong> },
          {
            label: text('common.status'),
            cell: (t) => (
              <StatusBadge tone={t.resolution ? 'success' : 'warning'}>
                {text(`topups.${t.resolution ?? t.review}`)}
              </StatusBadge>
            ),
          },
          {
            label: text('topups.process'),
            cell: (t) =>
              t.resolution ? (
                <>
                  {t.merchantName && <strong>{t.merchantName}</strong>}
                  <p>{t.note}</p>
                  <p className="text-muted">
                    {t.resolvedBy} · {time(t.resolvedAt!)}
                  </p>
                </>
              ) : (
                me.permissions.includes('money.settle') && (
                  <Button tone="soft" onClick={() => select({ t, reload })}>
                    {text('topups.process')}
                  </Button>
                )
              ),
          },
        ]}
      />
      {selected && <Resolve {...selected} close={() => select(undefined)} />}
    </>
  );
}
