'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, ErrorBox, Field, Label } from '../../components/ui/Controls';
import { ErrorState, Panel, Skeleton, Table, useFilters, type Page } from '../../components/ui/List';
import { api, RequestError, useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { creditRequest, creditWarning, remaining, type Limits } from './credit';

type Entry = {
  id: string; createdAt: string; kind: 'topup' | 'addon' | 'adjust';
  delta: number; balanceAfter: number; note: string | null;
};
type Props = { id: string; name: string; balance: number; readOnly: boolean; reload: () => void };

export function Credit(props: Props) {
  const { me } = useSession();
  const { number, time } = useFormat();
  const t = useTranslations();
  const { page, change } = useFilters();
  const [open, show] = useState(false);
  const ledger = useData<Page<Entry>>('shops/' + props.id + '/ledger?page=' + page);
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="font-bold">{t('customers.balance')} · {t('customers.creditAmount', { n: number(props.balance) })}</h2>
          <p className="text-muted">{t('customers.wallet.history')}</p>
        </div>
        {!props.readOnly && me.permissions.includes('money.adjust') && (
          <Button onClick={() => show(true)}>{t('customers.wallet.adjust')}</Button>
        )}
      </div>
      <Table<Entry> {...ledger} empty={t('customers.wallet.empty')} cols={[
        { label: t('audit.time'), cell: (l) => time(l.createdAt) },
        { label: t('common.action'), wide: true, cell: (l) => (
          <>{t(`customers.wallet.${l.kind}`)}{l.note && <p className="break-words text-muted">{l.note}</p>}</>
        ) },
        { label: t('customers.wallet.delta'), right: true, cell: (l) => (l.delta > 0 ? '+' : '') + number(l.delta) },
        { label: t('customers.balance'), right: true, cell: (l) => number(l.balanceAfter) },
      ]} />
      {open && <Adjust {...props} close={() => show(false)} reload={() => {
        if (page !== 1) change({});
        ledger.reload();
        props.reload();
      }} />}
    </Panel>
  );
}

function Adjust({ id, name, balance, close, reload }: Props & { close: () => void }) {
  const t = useTranslations('customers.wallet');
  const { number, vnd } = useFormat();
  const limits = useData<Limits>('credit-limits');
  const [request] = useState(creditRequest);
  const [sign, setSign] = useState(1);
  const [amount, setAmount] = useState('');
  const delta = /^[0-9]+$/.test(amount) ? sign * Number(amount) : 0;
  const warning = limits.data && creditWarning(delta, balance, limits.data);
  return (
    <ConfirmDialog title={t('adjust') + ' · ' + name} level={3} close={close} kind="own"
      submit={t(sign > 0 ? 'add' : 'subtract')} danger={sign < 0} disabled={!limits.data || !!warning}
      save={async (input) => {
        try {
          await api('shops/' + id + '/credit-adjustments', { ...input, delta, clientRef: request.id() });
        } catch (err) {
          request.failed(err instanceof RequestError ? err.code : undefined);
          throw err;
        }
        reload();
        return t('done');
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Label title={t('direction')}>
          <select value={sign} onChange={(e) => setSign(Number(e.target.value))}>
            <option value="1">{t('add')}</option>
            <option value="-1">{t('subtract')}</option>
          </select>
        </Label>
        <Field label={t('amount')} required inputMode="numeric" pattern="[0-9]+" maxLength={7}
          placeholder="100" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div aria-live="polite" className="grid gap-1 rounded-control bg-canvas p-3">
        <p>{t('rate', { unit: vnd(1000) })}</p>
        {amount && warning !== 'invalid' && (
          <strong>{t('preview', { before: number(balance), after: number(balance + delta), value: vnd(Math.abs(delta) * 1000) })}</strong>
        )}
        {limits.data ? (
          <p>{limits.data.unlimited ? t('unlimited') : t('left', { once: number(limits.data.once), left: number(remaining(limits.data)) })}</p>
        ) : limits.error ? <ErrorState error={limits.error} reload={limits.reload} /> : <Skeleton />}
        {amount && warning && <ErrorBox>{t(warning)}</ErrorBox>}
      </div>
      <Label title={t('category')}>
        <select name="category" required defaultValue="">
          <option value="" disabled>{t('choose')}</option>
          {(['COMPENSATION', 'PROMOTION', 'CORRECTION', 'OTHER'] as const).map((c) => <option key={c} value={c}>{t(c)}</option>)}
        </select>
      </Label>
      <Field label={t('note')} name="note" required pattern=".*\S.*" maxLength={200} placeholder={t('noteHint')} />
      <Field label={t('internal')} name="reason" required pattern=".*\S.*" maxLength={300} placeholder={t('reasonHint')} />
    </ConfirmDialog>
  );
}

export function CreditLimits() {
  const t = useTranslations('customers.wallet');
  const { number } = useFormat();
  const limits = useData<Limits>('credit-limits');
  const [open, show] = useState(false);
  if (!limits.data) return limits.error ? <ErrorState error={limits.error} reload={limits.reload} /> : <Skeleton />;
  const { once, day } = limits.data;
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="font-bold">{t('limits')}</h2>
          <p>{t('current', { once: number(once), day: number(day) })}</p>
        </div>
        <Button tone="plain" onClick={() => show(true)}>{t('edit')}</Button>
      </div>
      {open && (
        <ConfirmDialog level={3} title={t('limits')} submit={t('save')} reasonHint={t('limitReason')}
          close={() => show(false)} save={async (input) => {
            const next = { once: Number(input.once), day: Number(input.day) };
            if (next.once > next.day) throw new Error(t('order'));
            await api('credit-limits', { ...input, ...next, seenOnce: once, seenDay: day }, 'PUT');
            limits.reload();
            return t('saved');
          }}>
          <p>{t('help')}</p>
          <Field label={t('once')} name="once" type="number" min={0} max={1000000} required defaultValue={once} placeholder="1000" />
          <Field label={t('day')} name="day" type="number" min={0} max={1000000} required defaultValue={day} placeholder="5000" />
        </ConfirmDialog>
      )}
    </Panel>
  );
}
