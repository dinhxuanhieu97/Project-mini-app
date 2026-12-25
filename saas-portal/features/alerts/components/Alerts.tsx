'use client';
import type { AlertSettings } from '@saas/schema';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { SMTP_PRESETS, parseRecipients, presetFor, showSavedMask, type SmtpPresetId } from '../lib/alerts';
import { api } from '../../../lib/client';
import { BROWSER_NOTIFY_KEY } from './NewOrders';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { SelectMenu } from '../../../components/ui/SelectMenu';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

const BASE = '/api/proxy/manage/alerts';

export function Alerts() {
  const { shop } = useShop();
  const t = useTranslations('alerts');
  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
      </div>
      <Browser />
      {shop.role === 'STAFF' ? (
        <div className="card muted">{t('staff')}</div>
      ) : (
        <Email merchantId={shop.id} isOwner={shop.role === 'OWNER'} />
      )}
    </div>
  );
}

function Browser() {
  const [state, setState] = useState<'unsupported' | 'blocked' | 'on' | 'off'>('off');
  const t = useTranslations('alerts.browser');
  const read = useCallback(() => {
    if (typeof Notification === 'undefined') return setState('unsupported');
    if (Notification.permission === 'denied') return setState('blocked');
    setState(Notification.permission === 'granted' && localStorage.getItem(BROWSER_NOTIFY_KEY) === '1' ? 'on' : 'off');
  }, []);
  useEffect(read, [read]);

  async function toggle() {
    if (state === 'on') localStorage.removeItem(BROWSER_NOTIFY_KEY);
    else if ((await Notification.requestPermission()) === 'granted') localStorage.setItem(BROWSER_NOTIFY_KEY, '1');
    read();
  }

  return (
    <section className="card stack">
      <h2>{t('title')}</h2>
      <p className="muted">{t('intro')}</p>
      {state === 'unsupported' ? (
        <p>{t('unsupported')}</p>
      ) : state === 'blocked' ? (
        <p>{t('blocked')}</p>
      ) : (
        <div className="actions">
          <button type="button" className={state === 'on' ? 'btn btn--ghost' : 'btn'} onClick={() => void toggle()}>
            {t(state === 'on' ? 'turnOff' : 'turnOn')}
          </button>
          {state === 'on' && <span className="muted">{t('on')}</span>}
        </div>
      )}
    </section>
  );
}

function Email({ merchantId, isOwner }: { merchantId: string; isOwner: boolean }) {
  const [data, setData] = useState<{ settings: AlertSettings | null }>();
  const [preset, setPreset] = useState<SmtpPresetId>('gmail');
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState<'save' | 'test'>();
  const busy = pending !== undefined;
  const fieldId = useId();
  const unsaved = useFormUnsaved();
  const t = useTranslations('alerts.email');
  const ex = useTranslations('common.example');
  const format = useFormat();

  const load = useCallback((mode: 'settings' | 'delivery') => {
    api<{ settings: AlertSettings | null }>(BASE, { merchantId }).then((d) => {
      if (mode === 'delivery') {
        // Kết quả gửi thử không được thay cấu hình đang nhập.
        const lastSentAt = d.settings?.lastSentAt;
        const lastError = d.settings?.lastError;
        setData((current) => current?.settings
          ? { settings: { ...current.settings, lastSentAt, lastError } }
          : current);
        return;
      }
      setData(d);
      setPreset(d.settings ? presetFor(d.settings.smtpHost, d.settings.smtpPort) : 'gmail');
    }, setError);
  }, [merchantId]);
  useEffect(() => load('settings'), [load]);

  if (!data) return error ? <LoadError error={error} /> : <Loading label={t('loading')} shape="page" count={3} size="l" />;
  const s = data.settings;
  const chosen = SMTP_PRESETS.find((p) => p.id === preset);
  const savedMask = showSavedMask(s, unsaved.dirty, error);

  async function run(action: () => Promise<string>) {
    setPending('test');
    setError(undefined);
    setNotice(undefined);
    try {
      setNotice(await action());
    } catch (e) {
      setError(e);
    } finally {
      load('delivery');
      setPending(undefined);
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const value = (name: string) => String(f.get(name) ?? '');
    setPending('save');
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await api<{ settings: AlertSettings }>(BASE, {
        method: 'PUT',
        merchantId,
        json: {
          enabled: f.has('enabled'),
          smtpHost: chosen?.host ?? value('smtpHost'),
          smtpPort: chosen?.port ?? Number(value('smtpPort')),
          smtpUser: value('smtpUser'),
          ...(value('smtpPassword') ? { smtpPassword: value('smtpPassword') } : {}),
          ...(value('fromName').trim() ? { fromName: value('fromName') } : {}),
          recipients: parseRecipients(value('recipients')),
          onNewOrder: f.has('onNewOrder'),
          onPaid: f.has('onPaid'),
          onBooking: f.has('onBooking'),
          onFeedback: f.has('onFeedback'),
          password: value('password'),
        },
      });
      setData(r);
      unsaved.clear();
      (form.elements.namedItem('smtpPassword') as HTMLInputElement).value = '';
      setNotice(t('saved'));
    } catch (err) {
      setError(err);
    } finally {
      // Không giữ mật khẩu trên màn hình.
      const password = form.elements.namedItem('password') as HTMLInputElement | null;
      if (password) password.value = '';
      setPending(undefined);
    }
  }

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div className="field">
      <label htmlFor={`${fieldId}-${name}`}>{label}</label>
      {props.type === 'password'
        ? <PasswordInput id={`${fieldId}-${name}`} name={name} disabled={!isOwner || busy} verified={savedMask} {...props} />
        : <input id={`${fieldId}-${name}`} name={name} disabled={!isOwner || busy} {...props} />}
    </div>
  );
  const check = (name: string, label: string, on: boolean) => (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={on} disabled={!isOwner || busy} /> {label}
    </label>
  );

  return (
    <section className="card stack">
      <h2>{t('title')}</h2>
      <p className="muted">
        {t('intro')}
        {!isOwner && ` ${t('ownerOnly')}`}
      </p>
      <form
        key={s ? JSON.stringify([s.smtpHost, s.smtpUser, s.recipients]) : 'new'}
        className="stack alert-email"
        aria-busy={busy}
        onSubmit={save}
        onChange={(e) => { setNotice(undefined); unsaved.onChange(e); }}
      >
        <fieldset className="alert-email__group">
          <legend>{t('config')}</legend>
          <div className="alert-email__fields">
            {check('enabled', t('enabled'), s?.enabled ?? true)}
            <SelectMenu label={t('service')} value={preset} disabled={!isOwner || busy} onChange={(v) => setPreset(v as SmtpPresetId)}
              options={[...SMTP_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: 'custom', label: t('other') }]} />
            {preset === 'custom' && (
              <div className="alert-email__smtp">
                {input('smtpHost', t('host'), { defaultValue: s?.smtpHost, required: true, placeholder: ex('smtpHost') })}
                <SelectMenu name="smtpPort" label={t('port')} defaultValue={String(s?.smtpPort ?? 465)} disabled={!isOwner || busy}
                  options={[{ value: '465', label: '465 (SSL)' }, { value: '587', label: '587 (STARTTLS)' }]} />
              </div>
            )}
            {input('smtpUser', t('from'), { type: 'email', autoComplete: 'section-smtp username', defaultValue: s?.smtpUser, required: true, placeholder: ex('email') })}
            {input('smtpPassword', t(preset === 'gmail' ? 'gmailPassword' : 'password'), {
              type: 'password',
              autoComplete: 'section-smtp new-password',
              required: !s,
              placeholder: s ? t('passwordKept') : ex('mailPassword'),
              maxLength: 200,
            })}
            {input('fromName', t('sender'), { defaultValue: s?.fromName, maxLength: 80, placeholder: ex('shopName') })}
            <div className="field">
              <label htmlFor={`${fieldId}-recipients`}>{t('recipients')}</label>
              <p className="alert-email__hint" id={`${fieldId}-recipients-hint`}>{t('recipientsHint')}</p>
              <textarea id={`${fieldId}-recipients`} name="recipients" placeholder={ex('recipients')} aria-describedby={`${fieldId}-recipients-hint`} rows={3} required disabled={!isOwner || busy} defaultValue={s?.recipients.join('\n')} />
            </div>
          </div>
        </fieldset>
        <fieldset className="alert-email__group">
          <legend>{t('events')}</legend>
          <div className="alert-email__options">
            {check('onNewOrder', t('onNewOrder'), s?.onNewOrder ?? true)}
            {check('onPaid', t('onPaid'), s?.onPaid ?? true)}
            {check('onBooking', t('onBooking'), s?.onBooking ?? true)}
            {check('onFeedback', t('onFeedback'), s?.onFeedback ?? true)}
          </div>
        </fieldset>
        {isOwner && (
          <fieldset className="alert-email__group">
            <legend>{t('confirm')}</legend>
            <div className="alert-email__fields">
              {input('password', t('loginPassword'), {
                type: 'password',
                autoComplete: 'current-password',
                required: true,
                maxLength: 128,
                placeholder: ex('password'),
                // Ô đang hiện dấu sao vẫn trống: nói rõ việc cần làm thay cho câu mặc định của trình duyệt.
                onInvalid: (e) => e.currentTarget.setCustomValidity(t('passwordNeeded')),
                onInput: (e) => e.currentTarget.setCustomValidity(''),
              })}
            </div>
          </fieldset>
        )}
        <ErrorBox error={error} />
        {s?.lastError && <div className="alert alert--error">{t('lastError', { error: s.lastError })}</div>}
        {s?.lastSentAt && !s.lastError && <p className="muted">{t('lastSent', { at: format.dateTime(s.lastSentAt) })}</p>}
        {isOwner && (
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              {t(pending === 'save' ? 'saving' : 'save')}
            </button>
            {s && (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={() => void run(async () => t('testSent', { list: (await api<{ sentTo: string[] }>(`${BASE}/test`, { method: 'POST', merchantId })).sentTo.join(', ') }))}
              >
                {t(pending === 'test' ? 'testing' : 'test')}
              </button>
            )}
          </div>
        )}
      </form>
      <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>
    </section>
  );
}
