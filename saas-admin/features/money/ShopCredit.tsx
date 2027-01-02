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
      {open && <Adjust key={me.id + props.id} {...props} close={() => show(false)} reload={() => {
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
  const { me } = useSession();
  const [request] = useState(() => {
    try {
      const store = creditRequest(me.id, id);
      return { ...store, initial: store.read() };
    } catch {
      return null;
    }
  });
  const [pending, setPending] = useState(request?.initial);
  const [checked, setChecked] = useState(false);
  const [sign, setSign] = useState(pending && pending.delta < 0 ? -1 : 1);
  const [amount, setAmount] = useState(pending ? String(Math.abs(pending.delta)) : '');
  const delta = /^[0-9]+$/.test(amount) ? sign * Number(amount) : 0;
  const warning = !pending && limits.data && creditWarning(delta, balance, limits.data);
  return (
    <ConfirmDialog title={t('adjust') + ' · ' + name} level={3} close={() => {
        close();
        if (pending) reload();
      }} kind="own"
      submit={t(pending ? 'retryAdjustment' : sign > 0 ? 'add' : 'subtract')} danger={sign < 0} disabled={!request || (!pending && (!limits.data || !!warning))}
      save={async (input) => {
        if (!request) throw new Error(t('storageError'));
        const attempt = await request.begin(delta, input, pending ?? null).catch(() => { throw new Error(t('storageError')); });
        if (!attempt) throw new Error(t('mismatch'));
        try {
          const result = await api<{ balance: number }>('shops/' + id + '/credit-adjustments', {
            ...input, delta, clientRef: attempt.clientRef,
          });
          if (!Number.isSafeInteger(result?.balance)) throw new Error(t('pendingAdjustment'));
          request.finish(attempt.clientRef);
        } catch (err) {
          request.failed(attempt.clientRef, !!pending, err instanceof RequestError ? err.code : undefined);
          setPending(request.read());
          throw err;
        }
        reload();
        return t('done');
      }}>
      {!request && <ErrorBox>{t('storageError')}</ErrorBox>}
      {pending && request && (
        <div className="grid gap-2" role="status">
          <ErrorBox>{t('pendingAdjustment')}</ErrorBox>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 select-none">
            <input type="checkbox" className="size-5 min-h-0 w-5 shrink-0 p-0 accent-primary"
              checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            {t('verified')}
          </label>
          <Button tone="plain" disabled={!checked} onClick={() => {
            request.finish(pending.clientRef);
            close();
            reload();
          }}>{t('resolve')}</Button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Label title={t('direction')}>
          <select disabled={!!pending} value={sign} onChange={(e) => setSign(Number(e.target.value))}>
            <option value="1">{t('add')}</option>
            <option value="-1">{t('subtract')}</option>
          </select>
        </Label>
        <Field label={t('amount')} required inputMode="numeric" pattern="[0-9]+" maxLength={7}
          readOnly={!!pending} placeholder="100" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div aria-live="polite" className="grid gap-1 rounded-control bg-canvas p-3">
        <p>{t('rate', { unit: vnd(1000) })}</p>
        {!pending && amount && warning !== 'invalid' && (
          <strong>{t('preview', { before: number(balance), after: number(balance + delta), value: vnd(Math.abs(delta) * 1000) })}</strong>
        )}
        {limits.data ? (
          <p>{limits.data.unlimited ? t('unlimited') : t('left', { once: number(limits.data.once), left: number(remaining(limits.data)) })}</p>
        ) : limits.error ? <ErrorState error={limits.error} reload={limits.reload} /> : <Skeleton />}
        {amount && warning && <ErrorBox>{t(warning)}</ErrorBox>}
      </div>
      <Label title={t('category')}>
        {pending && <input type="hidden" name="category" value={pending.category} />}
        <select disabled={!!pending} name={pending ? undefined : 'category'} required defaultValue={pending?.category ?? ''}>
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
