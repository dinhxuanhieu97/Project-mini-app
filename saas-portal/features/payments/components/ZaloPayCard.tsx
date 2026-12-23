'use client';
import { type GatewayList } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import { useFormUnsaved } from '../../../lib/useUnsaved';

const URL = '/api/proxy/manage/payments/gateways';

/** Nối ZaloPay của cửa hàng. Khóa chỉ gửi đi, không bao giờ hiện lại. Nền tảng chưa mở cổng thì không hiện thẻ. */
export function ZaloPayCard({ merchantId, isOwner }: { merchantId: string; isOwner: boolean }) {
  const [data, setData] = useState<GatewayList>();
  const [mode, setMode] = useState<'view' | 'edit' | 'stop'>('view');
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unsaved = useFormUnsaved();
  const t = useTranslations('payments.zalopay');
  const format = useFormat();

  const load = useCallback(() => {
    setError(undefined);
    api<GatewayList>(URL, { merchantId }).then(setData, setError);
  }, [merchantId]);
  useEffect(load, [load]);

  function open(next: typeof mode) {
    setMode(next);
    setError(undefined);
    setDone(undefined);
    unsaved.clear();
  }

  async function submit(e: FormEvent<HTMLFormElement>, method: 'PUT' | 'DELETE') {
    e.preventDefault();
    const form = e.currentTarget;
    const json = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      setData(await api<GatewayList>(`${URL}/zalopay`, { method, json, merchantId }));
      open('view');
      setDone(t(method === 'PUT' ? 'saved' : 'stopped'));
    } catch (err) {
      setError(err);
      // Giữ các ô khác để sửa tiếp; không giữ mật khẩu trên màn hình.
      const password = form.elements.namedItem('password');
      if (password instanceof HTMLInputElement) password.value = '';
    } finally {
      setBusy(false);
    }
  }

  if (!data) return error ? <LoadError error={error} onRetry={load} /> : <p>{t('loading')}</p>;
  const linked = data.gateways.find((g) => g.provider === 'zalopay');
  if (!data.available.includes('zalopay') && !linked) return null;
  const editing = isOwner && (mode === 'edit' || !linked);
  const labels = { appId: t('appId'), key1: t('key1'), key2: t('key2'), password: t('password') };
  const password = (
    <label className="field">
      <span>{t('password')}</span>
      <PasswordInput name="password" required disabled={busy} autoComplete="current-password" maxLength={128} />
    </label>
  );

  return (
    <section className="card stack">
      <h2>{t('title')}</h2>
      <p className="muted">
        {t('intro')}
        {!isOwner && ` ${t('ownerOnly')}`}
      </p>
      <p>{t('webOnly')}</p>
      {data.sandbox && <div className="alert">{t('sandbox')}</div>}
      {linked && (
        <>
          <p>
            <span className="badge badge--pay-paid">{t('on')}</span> {t('linked', { id: linked.publicId, date: format.dateTime(linked.connectedAt) })}
          </p>
          {linked.rejected && (
            <div className="alert alert--error" role="alert">
              {t('rejected')}
            </div>
          )}
        </>
      )}
      {!linked && !isOwner && <p>{t('notLinked')}</p>}

      {editing && (
        <form className="stack" onSubmit={(e) => void submit(e, 'PUT')} aria-busy={busy} onChange={unsaved.onChange}>
          <ol className="steps">
            <li>{t('step1')}</li>
            <li>{t('step2')}</li>
            <li>{t('step3')}</li>
          </ol>
          <label className="field">
            <span>{t('appId')}</span>
            <input name="appId" required disabled={busy} defaultValue={linked?.publicId} placeholder={t('appIdExample')} inputMode="numeric" maxLength={9} autoComplete="off" />
          </label>
          {(['key1', 'key2'] as const).map((name) => (
            <label key={name} className="field">
              <span>{t(name)}</span>
              <PasswordInput name={name} required disabled={busy} autoComplete="off" maxLength={128} />
            </label>
          ))}
          {password}
          <ErrorBox error={error} labels={labels} />
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              {t(busy ? 'checking' : 'save')}
            </button>
            {linked && (
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => open('view')}>
                {t('keep')}
              </button>
            )}
          </div>
        </form>
      )}

      {isOwner && linked && mode === 'stop' && (
        <form className="stack" onSubmit={(e) => void submit(e, 'DELETE')} aria-busy={busy}>
          <p>{t('stopAsk')}</p>
          {password}
          <ErrorBox error={error} labels={labels} />
          <div className="actions">
            <button type="submit" className="btn btn--danger" disabled={busy}>
              {t(busy ? 'stopping' : 'stop')}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => open('view')}>
              {t('keepOn')}
            </button>
          </div>
        </form>
      )}

      {isOwner && linked && mode === 'view' && (
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={() => open('edit')}>
            {t('change')}
          </button>
          <button type="button" className="btn btn--ghost btn--danger-text" onClick={() => open('stop')}>
            {t('stop')}
          </button>
        </div>
      )}
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
    </section>
  );
}
