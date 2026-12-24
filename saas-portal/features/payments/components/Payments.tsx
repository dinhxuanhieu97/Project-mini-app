'use client';
import { BANKS, findBank, type PaymentAccount, type SepayStatus } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { SelectMenu } from '../../../components/ui/SelectMenu';
import { useFormat } from '../../../lib/i18n/provider';
import { needsVa } from '../lib/payments';
import { Transactions } from './Transactions';
import { GatewayCards } from './GatewayCards';
import { Loading } from '../../../components/ui/Loading';

const BASE = '/api/proxy/manage/payments';
const REFRESH_MS = 30_000;

interface AccountData {
  account: PaymentAccount | null;
  sepay: SepayStatus;
  webhookUrl: string;
  webhookKey?: string;
}

export function Payments() {
  const { shop, userEmail } = useShop();
  const t = useTranslations('payments');
  // Thẻ tài khoản cao thấp tùy cửa hàng: biết độ cao rồi mới vẽ thẻ giao dịch bên dưới, để thẻ này không bị đẩy đi.
  const [ready, setReady] = useState(shop.role === 'STAFF');
  // Đã cài tài khoản thì việc hằng ngày là xem tiền về, nên thẻ đó đứng đầu; chưa cài thì phần cài đặt đứng đầu.
  const [hasAccount, setHasAccount] = useState(false);
  const onReady = useCallback((has: boolean) => {
    setHasAccount(has);
    setReady(true);
  }, []);
  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
      </div>
      <div className="page-cols">
        {ready && hasAccount && <Transactions merchantId={shop.id} />}
        {shop.role !== 'STAFF' && <Account merchantId={shop.id} isOwner={shop.role === 'OWNER'} userEmail={userEmail} onReady={onReady} />}
        {ready && shop.role !== 'STAFF' && <GatewayCards key={shop.id} merchantId={shop.id} isOwner={shop.role === 'OWNER'} />}
        {ready && !hasAccount && <Transactions merchantId={shop.id} />}
      </div>
    </div>
  );
}

/** Số khách đang chuyển vào. */
const receiving = (a: PaymentAccount) => a.vaNumber ?? a.accountNumber;

function Account({ merchantId, isOwner, userEmail, onReady }: { merchantId: string; isOwner: boolean; userEmail: string; onReady: (hasAccount: boolean) => void }) {
  const [data, setData] = useState<AccountData>();
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unsaved = useFormUnsaved();
  const t = useTranslations('payments');
  const [verified, setVerified] = useState(false);
  /** Ngân hàng đang chọn trong form, chưa chắc đã lưu. */
  const [picked, setPicked] = useState<string>();

  const load = useCallback(() => {
    api<AccountData>(`${BASE}/account`, { merchantId }).then(
      (r) => {
        setData(r);
        onReady(!!r.account);
      },
      (e) => {
        setError(e);
        onReady(false);
      },
    );
  }, [merchantId, onReady]);
  useEffect(load, [load]);
  // Shop làm theo hướng dẫn trên SePay rồi quay lại đây xem: tự cập nhật tình trạng, không đụng tới form.
  useEffect(() => {
    const timer = setInterval(() => {
      api<AccountData>(`${BASE}/account`, { merchantId }).then((r) => setData((d) => d && { ...d, sepay: r.sepay }), () => undefined);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [merchantId]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const value = (name: string) => String(fields.get(name) ?? '');
    const rotate = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'rotate';
    setBusy(true);
    setError(undefined);
    setSaved(undefined);
    setVerified(false);
    try {
      if (rotate) {
        const r = await api<{ webhookKey: string }>(`${BASE}/account/webhook-key`, { method: 'POST', json: { password: value('password') }, merchantId });
        setKey(r.webhookKey);
        setData((d) => d && { ...d, sepay: { state: 'waiting' } });
      } else {
        const r = await api<AccountData>(`${BASE}/account`, {
          method: 'PUT',
          json: { bankCode: value('bankCode'), accountNumber: value('accountNumber'), vaNumber: value('vaNumber'), accountName: value('accountName'), password: value('password') },
          merchantId,
        });
        const old = data?.account && receiving(data.account);
        setData(r);
        setPicked(undefined);
        if (r.webhookKey) setKey(r.webhookKey);
        setSaved(
          old && r.account && old !== receiving(r.account) ? t('account.savedChanged', { old }) : t('account.saved'),
        );
        unsaved.clear();
      }
      setVerified(true);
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
  const savedBank = a ? findBank(a.bankCode) : undefined;
  const bank = picked ? findBank(picked) : savedBank;
  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span>{label}</span>
      {props.type === 'password' ? <PasswordInput name={name} required disabled={!isOwner || busy} verified={verified} {...props} /> : <input name={name} required disabled={!isOwner || busy} {...props} />}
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
        {a && !savedBank && <div className="alert alert--warn">{t('account.bankUnknown', { code: a.bankCode })}</div>}
        {a?.accountName.includes('@') && <div className="alert alert--warn">{t('account.nameIsEmail')}</div>}
        <form key={a?.updatedAt ?? 'new'} className="stack" onSubmit={submit} aria-busy={busy} onChange={(e) => { setSaved(undefined); setVerified(false); unsaved.onChange(e); }}>
          <SelectMenu
            name="bankCode"
            label={t('account.bank')}
            options={BANKS.map((b) => ({ value: b.code, label: b.name, ...(b.notice === 'none' ? { hint: t('account.bankNone') } : {}) }))}
            defaultValue={savedBank?.code}
            placeholder={t('account.bankChoose')}
            required
            disabled={!isOwner || busy}
            onChange={setPicked}
          >
            {bank?.notice === 'none' && <p className="muted">{t('account.noticeNone', { bank: bank.name })}</p>}
          </SelectMenu>
          {input('accountNumber', t('account.number'), { defaultValue: a?.accountNumber, placeholder: t('account.numberExample'), maxLength: 30, autoComplete: 'off' })}
          {needsVa(bank, a?.vaNumber) && (
            <label className="field">
              <span>{t('account.va')}</span>
              <input name="vaNumber" placeholder={t('account.vaExample')} defaultValue={a?.vaNumber} maxLength={30} autoComplete="off" disabled={!isOwner || busy} aria-describedby="va-hint" />
              <small id="va-hint" className="muted">
                {bank?.notice === 'va' && `${t('account.noticeVa', { bank: bank.name })} `}
                {bank?.notice === 'maybe' && `${t('account.noticeMaybe', { bank: bank.name })} `}
                {t('account.vaHint')}
              </small>
            </label>
          )}
          {input('accountName', t('account.name'), { defaultValue: a?.accountName, placeholder: t('account.nameExample'), maxLength: 120, autoComplete: 'off' })}
          {/* Trình quản lý mật khẩu điền email vào ô chữ đứng ngay trước ô mật khẩu; có ô này thì nó không điền vào tên chủ tài khoản (S399). */}
          {isOwner && <input type="text" autoComplete="username" defaultValue={userEmail} readOnly hidden />}
          {isOwner && input('password', t('account.password'), { type: 'password', placeholder: t('account.passwordExample'), autoComplete: 'current-password', maxLength: 128 })}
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
          {savedBank?.notice === 'none' ? (
            <p>{t('sepay.none', { bank: savedBank.name })}</p>
          ) : (
            <>
              <SepayState status={data.sepay} />
              {key && (
                <div className="alert">
                  {t('sepay.keyOnce')}
                  <code className="secret">{key}</code>
                </div>
              )}
              {/* Nối xong thì hướng dẫn gấp lại; đang có khóa mới cần dán thì mở ra. */}
              <details key={`${data.sepay.state}:${!!key}`} className="more" open={data.sepay.state !== 'ok' || !!key}>
                <summary>{t('sepay.help')}</summary>
                <ol className="steps">
                  <li>{t('sepay.link')}</li>
                  <li>
                    {t('sepay.webhook')}
                    <code className="secret">{data.webhookUrl}</code>
                  </li>
                  <li>{t('sepay.accounts')}</li>
                  <li>
                    {t('sepay.apiKey')} {!key && <span className="muted">{t('sepay.keyHidden')}</span>}
                  </li>
                  <li>{t('sepay.code')}</li>
                  <li>{t('sepay.retry')}</li>
                </ol>
              </details>
            </>
          )}
        </section>
      )}
    </>
  );
}

function SepayState({ status }: { status: SepayStatus }) {
  const t = useTranslations('payments.sepay.status');
  const format = useFormat();
  const at = status.at ? format.dateTime(status.at) : '';
  return (
    <p role="status" className="sepay-state">
      <span className={`badge badge--pay-${status.state === 'ok' ? 'paid' : 'unpaid'}`}>{t(status.state)}</span>{' '}
      {status.state === 'waiting' ? t('waitingText') : status.state === 'ok' ? t('okText', { at }) : t(status.error ?? 'BAD_DATA', { at })}
    </p>
  );
}
