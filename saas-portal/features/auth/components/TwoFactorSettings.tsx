'use client';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { api } from '../../../lib/client';
import { qrModel } from '../../../lib/qr';
import { Loading } from '../../../components/ui/Loading';

const strong = { b: (text: ReactNode) => <strong>{text}</strong> };

interface Me {
  user: { email: string; emailVerified?: boolean; twoFactorEnabled?: boolean };
  merchants: { role: string }[];
}

/** Xác thực 2 lớp ở trang Cài đặt (BR-070): công tắc bật/tắt, tùy người dùng; mã dự phòng, tạo lại mã. */
export function TwoFactorSettings() {
  const t = useTranslations('auth.twoFactor');
  const common = useTranslations('common');
  const auth = useTranslations('auth');
  const ex = useTranslations('common.example');
  const [me, setMe] = useState<Me>();
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string }>();
  const [codes, setCodes] = useState<string[]>();
  const [verified, setVerified] = useState(false);
  const [mode, setMode] = useState<'idle' | 'disable' | 'regenerate'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const load = () => api<Me>('/api/proxy/auth/me').then(setMe).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function call<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(undefined);
    try {
      return await fn();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    const r = await call(() => api<{ secret: string; otpauthUri: string }>('/api/proxy/auth/2fa/setup', { method: 'POST' }));
    if (r) setSetup(r);
  }

  async function enable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const json = Object.fromEntries(new FormData(e.currentTarget));
    const r = await call(() => api<{ recoveryCodes: string[] }>('/api/proxy/auth/2fa/enable', { method: 'POST', json }));
    if (!r) return;
    setSetup(undefined);
    setCodes(r.recoveryCodes);
    await load();
  }

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const json = Object.fromEntries(new FormData(e.currentTarget));
    const path = mode === 'disable' ? 'disable' : 'recovery-codes';
    const r = await call(() => api<{ recoveryCodes?: string[] }>(`/api/proxy/auth/2fa/${path}`, { method: 'POST', json }));
    setVerified(!!r);
    if (!r) return;
    setMode('idle');
    setCodes(r.recoveryCodes);
    await load();
  }

  if (!me) return error ? <LoadError error={error} /> : <Loading count={1} size="l" />;
  const on = !!me.user.twoFactorEnabled;
  // Chưa xác minh email thì chưa bật được (S211); dải nhắc ở đầu trang có nút gửi lại thư.
  const needsEmail = !on && me.user.emailVerified === false;
  // Công tắc hiện trạng thái người dùng muốn: đang làm bước bật thì sáng, đang xác nhận tắt thì tối.
  const checked = on ? mode !== 'disable' : !!setup;

  function toggle() {
    setError(undefined);
    if (on) setMode(mode === 'disable' ? 'idle' : 'disable');
    else if (setup) setSetup(undefined);
    else void start();
  }

  return (
    <section className="card stack">
      <div className="switch-row">
        <div className="switch-row__text">
          <h2 id="tfa-title">{t('title')}</h2>
          <p className="muted" id="tfa-desc">
            {t('intro')}
          </p>
          {needsEmail && (
            <p id="tfa-need-email">
              {t.rich('needEmail', strong)}
            </p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={checked}
          aria-labelledby="tfa-title"
          aria-describedby={needsEmail ? 'tfa-desc tfa-need-email' : 'tfa-desc'}
          onClick={toggle}
          disabled={busy || needsEmail}
        />
      </div>

      {codes && (
        <div className="alert alert--warn" role="status">
          {t.rich('saveCodes', { ...strong, n: codes.length })}
          <pre className="recovery-codes">{codes.join('\n')}</pre>
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}>
              {t('copy')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setCodes(undefined)}>
              {t('saved')}
            </button>
          </div>
        </div>
      )}

      <ErrorBox error={error} />

      {!on && setup && (
        <form className="stack" onSubmit={enable}>
          <ol className="steps">
            <li>{t('step1')}</li>
            <li>{t('step2')}</li>
          </ol>
          <Qr text={setup.otpauthUri} label={t('qr')} />
          <small className="muted">
            {t.rich('manual', { secret: setup.secret, code: (text) => <code>{text}</code> })}
          </small>
          <label className="field">
            <span>{auth('password')}</span>
            <PasswordInput name="password" placeholder={ex('password')} required autoComplete="current-password" />
          </label>
          <label className="field">
            <span>{t('code')}</span>
            <input name="code" placeholder={ex('otp')} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
          </label>
          <div className="actions">
            <button className="btn" disabled={busy}>
              {t(busy ? 'checking' : 'enable')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setSetup(undefined)}>
              {common('cancel')}
            </button>
          </div>
        </form>
      )}

      {on && mode === 'idle' && (
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={() => setMode('regenerate')}>
            {t('newCodes')}
          </button>
        </div>
      )}

      {on && mode !== 'idle' && (
        <form className="stack" onSubmit={confirm} onChange={() => setVerified(false)}>
          {mode === 'disable' && <p className="muted">{t('disableHint')}</p>}
          <label className="field">
            <span>{auth('password')}</span>
            <PasswordInput name="password" verified={verified} placeholder={ex('password')} required autoComplete="current-password" />
          </label>
          <label className="field">
            <span>{t('anyCode')}</span>
            <input name="code" placeholder={ex('otp')} autoComplete="one-time-code" maxLength={9} required />
          </label>
          <div className="actions">
            <button className={mode === 'disable' ? 'btn btn--danger' : 'btn'} disabled={busy}>
              {t(mode === 'disable' ? 'disable' : 'create')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setMode('idle')}>
              {common('cancel')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Qr({ text, label }: { text: string; label: string }) {
  const { size, path } = qrModel(text);
  return (
    <svg className="totp-qr" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label={label}>
      <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
