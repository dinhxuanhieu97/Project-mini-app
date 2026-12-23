'use client';
import { GATEWAY_LABELS, type BankTransaction, type PaymentAccount } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { GatewayCards } from './GatewayCards';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

const BASE = '/api/proxy/manage/payments';
const REFRESH_MS = 30_000;

interface AccountData {
  account: PaymentAccount | null;
  webhookUrl: string;
  webhookKey?: string;
}

export function Payments() {
  const { shop, userEmail } = useShop();
  const t = useTranslations('payments');
  // Thẻ tài khoản cao thấp tùy cửa hàng: biết độ cao rồi mới vẽ thẻ giao dịch bên dưới, để thẻ này không bị đẩy đi.
  const [ready, setReady] = useState(shop.role === 'STAFF');
  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
      </div>
      <div className="page-cols">
        {shop.role !== 'STAFF' && <Account merchantId={shop.id} isOwner={shop.role === 'OWNER'} userEmail={userEmail} onReady={() => setReady(true)} />}
        {ready && shop.role !== 'STAFF' && <GatewayCards key={shop.id} merchantId={shop.id} isOwner={shop.role === 'OWNER'} />}
        {ready && <Transactions merchantId={shop.id} />}
      </div>
    </div>
  );
}

function Account({ merchantId, isOwner, userEmail, onReady }: { merchantId: string; isOwner: boolean; userEmail: string; onReady: () => void }) {
  const [data, setData] = useState<AccountData>();
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unsaved = useFormUnsaved();
  const t = useTranslations('payments');

  const load = useCallback(() => {
    api<AccountData>(`${BASE}/account`, { merchantId }).then(setData, setError).finally(onReady);
  }, [merchantId]);
  useEffect(load, [load]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const value = (name: string) => String(fields.get(name) ?? '');
    const rotate = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'rotate';
    setBusy(true);
    setError(undefined);
    setSaved(undefined);
    try {
      if (rotate) {
        const r = await api<{ webhookKey: string }>(`${BASE}/account/webhook-key`, { method: 'POST', json: { password: value('password') }, merchantId });
        setKey(r.webhookKey);
      } else {
        const r = await api<AccountData>(`${BASE}/account`, {
          method: 'PUT',
          json: { bankCode: value('bankCode'), accountNumber: value('accountNumber'), accountName: value('accountName'), password: value('password') },
          merchantId,
        });
        const old = data?.account?.accountNumber;
        setData(r);
        if (r.webhookKey) setKey(r.webhookKey);
        setSaved(
          old && old !== r.account?.accountNumber ? t('account.savedChanged', { old }) : t('account.saved'),
        );
        unsaved.clear();
      }
    } catch (err) {
      setError(err);
    } finally {
      // Không giữ mật khẩu trên màn hình.
      (form.elements.namedItem('password') as HTMLInputElement).value = '';
      setBusy(false);
    }
  }

  if (!data) return error ? <LoadError error={error} /> : <section className="card"><Loading label={t('account.loading')} shape="fields" count={4} /></section>;
  const a = data.account;
  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span>{label}</span>
      {props.type === 'password' ? <PasswordInput name={name} required disabled={!isOwner || busy} {...props} /> : <input name={name} required disabled={!isOwner || busy} {...props} />}
    </label>
  );
  return (
    <>
      <section className="card stack">
        <h2>{t('account.title')}</h2>
        <p className="muted">
          {t('account.intro')}
          {!a && ` ${t('account.none')}`}
          {!isOwner && ` ${t('account.ownerOnly')}`}
        </p>
        {a?.accountName.includes('@') && <div className="alert alert--warn">{t('account.nameIsEmail')}</div>}
        <form key={a?.updatedAt ?? 'new'} className="stack" onSubmit={submit} aria-busy={busy} onChange={(e) => { setSaved(undefined); unsaved.onChange(e); }}>
          {input('bankCode', t('account.bankCode'), { defaultValue: a?.bankCode, placeholder: t('account.bankCodeExample'), maxLength: 20 })}
          {input('accountNumber', t('account.number'), { defaultValue: a?.accountNumber, maxLength: 30, autoComplete: 'off' })}
          {input('accountName', t('account.name'), { defaultValue: a?.accountName, maxLength: 120, autoComplete: 'off' })}
          {/* Trình quản lý mật khẩu điền email vào ô chữ đứng ngay trước ô mật khẩu; có ô này thì nó không điền vào tên chủ tài khoản (S399). */}
          {isOwner && <input type="text" autoComplete="username" defaultValue={userEmail} readOnly hidden />}
          {isOwner && input('password', t('account.password'), { type: 'password', autoComplete: 'current-password', maxLength: 128 })}
          <ErrorBox error={error} />
          {isOwner && (
            <div className="actions">
              <button type="submit" className="btn" disabled={busy}>
                {t(busy ? 'account.processing' : 'account.save')}
              </button>
              {a && (
                <button type="submit" value="rotate" className="btn btn--ghost" disabled={busy} formNoValidate>
                  {t('account.rotate')}
                </button>
              )}
            </div>
          )}
        </form>
        <StatusNotice onDismiss={() => setSaved(undefined)}>{saved}</StatusNotice>
      </section>
      {a && (
        <section className="card stack">
          <h2>{t('sepay.title')}</h2>
          <ol className="steps">
            <li>{t('sepay.link')}</li>
            <li>
              {t('sepay.webhook')}
              <code className="secret">{data.webhookUrl}</code>
            </li>
            <li>{t('sepay.apiKey')}</li>
            <li>{t('sepay.code')}</li>
          </ol>
          {key ? (
            <div className="alert">
              {t('sepay.keyOnce')}
              <code className="secret">{key}</code>
            </div>
          ) : (
            <p className="muted">{t('sepay.keyHidden')}</p>
          )}
        </section>
      )}
    </>
  );
}

function Transactions({ merchantId }: { merchantId: string }) {
  const [items, setItems] = useState<BankTransaction[]>();
  const [error, setError] = useState<unknown>();
  const tr = useTranslations('payments');
  const format = useFormat();

  const load = useCallback(() => {
    api<{ items: BankTransaction[] }>(`${BASE}/transactions`, { merchantId }).then((r) => {
      setItems(r.items);
      setError(undefined);
    }, setError);
  }, [merchantId]);
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <section className="card stack">
      <div className="head">
        <h2>{tr('txns.title')}</h2>
        <button type="button" className="btn btn--ghost" onClick={load}>
          {tr('txns.reload')}
        </button>
      </div>
      <ErrorBox error={error} />
      {!items ? (
        !error && <Loading label={tr('txns.loading')} count={3} />
      ) : !items.length ? (
        <p className="muted">{tr('txns.empty')}</p>
      ) : (
        <ul className="txns">
          {items.map((t) => (
            <li key={t.id}>
              <strong>+{format.vnd(t.amount)}</strong>
              <span>{t.orderCode ?? '—'}</span>
              <span className="muted">{format.dateTime(t.paidAt)}</span>
              <span className="muted txns__content">
                {t.source === 'bank' ? `${t.content || tr('txns.noContent')} · ${tr('txns.account', { number: t.accountNumber })}` : tr('txns.gateway', { name: GATEWAY_LABELS[t.source], id: t.content })}
              </span>
              {t.review && <span className="badge badge--pay-unpaid">{tr('txns.review', { reason: tr(`reason.${t.review}`) })}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
