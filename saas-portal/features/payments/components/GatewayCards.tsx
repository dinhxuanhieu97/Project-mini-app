'use client';
import { useShop } from '../../../components/layout/Shell';
import { featureReason } from '../../entitlements/lib/locks';
import { LockedButton } from '../../entitlements/components/FeatureLock';
import { GATEWAY_LABELS, GATEWAY_PROVIDERS, type GatewayList, type GatewayProvider } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import { useFormUnsaved } from '../../../lib/useUnsaved';

const URL = '/api/proxy/manage/payments/gateways';

/** Phần khác nhau giữa các cổng: các bước và ô nhập. `publicField` là mã hiện lại được, các ô còn lại là khóa bí mật. */
const FORMS = {
  zalopay: { steps: ['step1', 'step2', 'step3'], publicField: 'appId', example: 'appIdExample', numeric: true, maxLength: 9, secrets: ['key1', 'key2'] },
  momo: { steps: ['step1', 'step2', 'step3', 'step4'], publicField: 'partnerCode', example: 'partnerCodeExample', numeric: false, maxLength: 50, secrets: ['accessKey', 'secretKey'] },
} as const satisfies Record<GatewayProvider, object>;

/** Các cổng nhận tiền của cửa hàng. Khi bị khóa, vẫn hiện từng cổng để giải thích và cho ngừng kết nối cũ. */
export function GatewayCards({ merchantId, isOwner }: { merchantId: string; isOwner: boolean }) {
  const [data, setData] = useState<GatewayList>();
  const [error, setError] = useState<unknown>();
  const t = useTranslations('payments.gateway');
  const { features } = useShop();

  const load = useCallback(() => {
    setError(undefined);
    api<GatewayList>(URL, { merchantId }).then(setData, setError);
  }, [merchantId]);
  useEffect(load, [load]);

  if (!data) return error ? <LoadError error={error} onRetry={load} /> : <p>{t('loading')}</p>;
  const shown = GATEWAY_PROVIDERS.filter((p) => !features.wallet_gateways || data.available.includes(p) || data.gateways.some((g) => g.provider === p));
  if (!shown.length) return null;
  return (
    <div className="stack">
      {shown.map((p) => (
        <GatewayCard key={p} provider={p} data={data} onData={setData} merchantId={merchantId} isOwner={isOwner} />
      ))}
    </div>
  );
}

/** Nối một cổng. Khóa chỉ gửi đi, không bao giờ hiện lại. */
function GatewayCard({ provider, data, onData, merchantId, isOwner }: { provider: GatewayProvider; data: GatewayList; onData: (d: GatewayList) => void; merchantId: string; isOwner: boolean }) {
  const { features, lockReasons } = useShop();
  const [mode, setMode] = useState<'view' | 'edit' | 'stop'>('view');
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const unsaved = useFormUnsaved();
  const t = useTranslations('payments.gateway');
  const own = useTranslations('payments');
  const ex = useTranslations('common.example');
  const name = GATEWAY_LABELS[provider];
  const form = FORMS[provider];
  const text = (key: string) => own(`${provider}.${key}` as Parameters<typeof own>[0]);
  const format = useFormat();

  function open(next: typeof mode) {
    setMode(next);
    setError(undefined);
    setDone(undefined);
    unsaved.clear();
  }

  async function submit(e: FormEvent<HTMLFormElement>, method: 'PUT' | 'DELETE') {
    e.preventDefault();
    const el = e.currentTarget;
    const json = Object.fromEntries(new FormData(el));
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      onData(await api<GatewayList>(`${URL}/${provider}`, { method, json, merchantId }));
      open('view');
      setVerified(true);
      setDone(t(method === 'PUT' ? 'saved' : 'stopped', { name }));
    } catch (err) {
      setError(err);
      setVerified(false);
      // Giữ các ô khác để sửa tiếp; không giữ mật khẩu trên màn hình.
      const password = el.elements.namedItem('password');
      if (password instanceof HTMLInputElement) password.value = '';
    } finally {
      setBusy(false);
    }
  }

  const linked = data.gateways.find((g) => g.provider === provider);
  const editing = features.wallet_gateways && isOwner && mode === 'edit';
  useEffect(() => {
    if (!features.wallet_gateways && mode === 'edit') open('view');
  }, [features.wallet_gateways, mode]);
  const labels = { ...Object.fromEntries([form.publicField, ...form.secrets].map((k) => [k, text(k)])), password: t('password') };
  const password = (
    <label className="field">
      <span>{t('password')}</span>
      <PasswordInput name="password" verified={verified} placeholder={ex('password')} required disabled={busy} autoComplete="current-password" maxLength={128} />
    </label>
  );

  return (
    <section className="card stack">
      <h2>{t('title', { name })}</h2>
      <p className="muted">
        {text('intro')}
        {!isOwner && ` ${t('ownerOnly')}`}
      </p>
      {features.wallet_gateways && <p>{t('webOnly', { name })}</p>}
      {data.sandbox.includes(provider) && <div className="alert">{t('sandbox', { name })}</div>}
      {linked && (
        <>
          <p>
            <span className={features.wallet_gateways ? 'badge badge--pay-paid' : 'badge'}>{t(features.wallet_gateways ? 'on' : 'off')}</span> {t('linked', { label: text(form.publicField), id: linked.publicId, date: format.dateTime(linked.connectedAt) })}
          </p>
          {linked.rejected && (
            <div className="alert alert--error" role="alert">
              {text('rejected')}
            </div>
          )}
          {linked.callbackRejected && (
            <div className="alert alert--error" role="alert">
              {text('callbackRejected')}
            </div>
          )}
        </>
      )}
      {!linked && !isOwner && <p>{t('notLinked', { name })}</p>}

      {editing && (
        <form className="stack" onSubmit={(e) => void submit(e, 'PUT')} aria-busy={busy} onChange={(e) => { setVerified(false); unsaved.onChange(e); }}>
          <ol className="steps">
            {form.steps.map((s) => (
              <li key={s}>{text(s)}</li>
            ))}
          </ol>
          <label className="field">
            <span>{text(form.publicField)}</span>
            <input name={form.publicField} required disabled={busy} defaultValue={linked?.publicId} placeholder={text(form.example)} inputMode={form.numeric ? 'numeric' : undefined} maxLength={form.maxLength} spellCheck={false} autoComplete="off" />
          </label>
          {form.secrets.map((key) => (
            <label key={key} className="field">
              <span>{text(key)}</span>
              <PasswordInput name={key} placeholder={ex('secret')} required disabled={busy} autoComplete="off" maxLength={128} />
            </label>
          ))}
          {password}
          <ErrorBox error={error} labels={labels} />
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              {t(busy ? 'checking' : 'save', { name })}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => open('view')}>
              {t(linked ? 'keep' : 'later')}
            </button>
          </div>
        </form>
      )}

      {isOwner && linked && mode === 'stop' && (
        <form className="stack" onSubmit={(e) => void submit(e, 'DELETE')} aria-busy={busy} onChange={() => setVerified(false)}>
          <p>{t('stopAsk', { name })}</p>
          {password}
          <ErrorBox error={error} labels={labels} />
          <div className="actions">
            <button type="submit" className="btn btn--danger" disabled={busy}>
              {t(busy ? 'stopping' : 'stop', { name })}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => open('view')}>
              {t('keepOn')}
            </button>
          </div>
        </form>
      )}

      {!features.wallet_gateways && mode !== 'stop' && (
        <div className="actions">
          <LockedButton label={linked ? t('title', { name }) : t('connect', { name })} featureKey="wallet_gateways" reason={featureReason('wallet_gateways', lockReasons.wallet_gateways)} />
        </div>
      )}
      {features.wallet_gateways && isOwner && !linked && mode === 'view' && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => open('edit')}>
            {t('connect', { name })}
          </button>
        </div>
      )}
      {isOwner && linked && mode === 'view' && (
        <div className="actions">
          {features.wallet_gateways && <button type="button" className="btn btn--ghost" onClick={() => open('edit')}>
            {t('change')}
          </button>}
          <button type="button" className="btn btn--ghost btn--danger-text" onClick={() => open('stop')}>
            {t('stop', { name })}
          </button>
        </div>
      )}
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
    </section>
  );
}
