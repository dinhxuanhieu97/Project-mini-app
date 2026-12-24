'use client';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { ErrorBox } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LegalNotice } from '../../../components/ui/LegalNotice';
import { ApiFail, api } from '../../../lib/client';
import { FLASH_KEY, SHOP_KEY } from '../../../lib/session-keys';
import { afterLogin } from '../../templates/lib/templates';
import { PROVIDER_NAME, templateOf, type Provider } from '../lib/oauth';

interface Pending {
  step: 'signup' | 'password' | 'otp';
  provider: Provider;
  email: string | null;
  name: string | null;
  next: string | null;
}

const strong = { b: (text: ReactNode) => <strong className="auth__email">{text}</strong> };

function OtpField() {
  const t = useTranslations('auth');
  const ex = useTranslations('common.example');
  return (
    <label className="field">
      <span>{t('otp')}</span>
      <InputIcon icon="otp">
        <input name="otp" placeholder={ex('otp')} autoComplete="one-time-code" maxLength={9} required autoFocus />
      </InputIcon>
      <small className="muted">{t('otpHint')}</small>
    </label>
  );
}

/** Bước còn lại sau khi Google/Facebook xác nhận: đặt tên cửa hàng, nối tài khoản cũ, hoặc nhập mã 2FA. */
export function ContinueLogin() {
  const t = useTranslations('auth');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
  const [p, setP] = useState<Pending>();
  const [needOtp, setNeedOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    api<Pending>('/api/auth/oauth/pending', { method: 'POST', json: {} }).then(setP).catch(setError);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!p) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const templateSlug = templateOf(p.next);
    setBusy(true);
    setError(undefined);
    try {
      if (p.step === 'signup') {
        const r = await api<{ merchants: { id: string }[] }>('/api/auth/oauth/signup', { method: 'POST', json: { ...fields, ...(templateSlug ? { templateSlug } : {}) } });
        localStorage.setItem(SHOP_KEY, r.merchants[0]!.id);
        if (templateSlug) sessionStorage.setItem(FLASH_KEY, t('continue.created'));
        window.location.replace(templateSlug ? '/builder' : '/');
      } else {
        await api(`/api/auth/oauth/${p.step === 'otp' ? 'otp' : 'confirm'}`, { method: 'POST', json: fields });
        window.location.replace(afterLogin(p.next));
      }
    } catch (err) {
      if (err instanceof ApiFail && err.code === 'OTP_REQUIRED') setNeedOtp(true);
      else setError(err);
      setBusy(false);
    }
  }

  const provider = p ? PROVIDER_NAME[p.provider] : '';
  return (
    <div className="center">
      <form className="card auth" onSubmit={submit} method="post">
        <ProductBrand />
        <h1>{!p ? t('signIn') : p.step === 'signup' ? t('createShop') : p.step === 'password' ? t('continue.linkTitle', { provider }) : t('continue.otpTitle')}</h1>
        {!p && !error && <p role="status">{common('loading')}</p>}

        {p?.step === 'signup' && (
          <>
            <p className="muted">
              {p.email ? t.rich('continue.confirmedEmail', { ...strong, provider, email: p.email }) : t('continue.confirmed', { provider })}
            </p>
            <label className="field">
              <span>{t('shopName')}</span>
              <InputIcon icon="shop">
                <input name="shopName" required maxLength={120} placeholder={t('shopExample')} autoFocus />
              </InputIcon>
            </label>
            <label className="field">
              <span>{t('yourName')}</span>
              <InputIcon icon="user">
                <input name="name" placeholder={ex('personName')} required maxLength={120} autoComplete="name" defaultValue={p.name ?? ''} />
              </InputIcon>
            </label>
            {!p.email && (
              <label className="field">
                <span>{t('email')}</span>
                <InputIcon icon="email">
                  <input name="email" type="email" required autoComplete="email" placeholder={ex('email')} />
                </InputIcon>
                <small className="muted">{t('continue.noEmail', { provider })}</small>
              </label>
            )}
          </>
        )}

        {p?.step === 'password' && (
          <>
            <p className="muted">
              {t.rich('continue.exists', { ...strong, provider, email: p.email ?? '' })}
            </p>
            <input className="sr-only" name="" type="email" autoComplete="username" defaultValue={p.email ?? ''} tabIndex={-1} aria-hidden="true" readOnly />
            <label className="field">
              <span>{t('continue.portalPassword')}</span>
              <InputIcon icon="password">
                <PasswordInput name="password" placeholder={ex('password')} required autoComplete="current-password" />
              </InputIcon>
            </label>
            {needOtp && <OtpField />}
            <Link className="auth__forgot" href="/forgot-password">
              {t('continue.forgot')}
            </Link>
          </>
        )}

        {p?.step === 'otp' && (
          <>
            <p className="muted">{t('continue.needOtp', { provider })}</p>
            <OtpField />
          </>
        )}

        <ErrorBox error={error} />
        {p && (
          <button className="btn" disabled={busy}>
            {t(busy ? 'sending' : p.step === 'signup' ? 'createShop' : p.step === 'password' ? 'continue.linkAndSignIn' : 'signIn')}
          </button>
        )}
        {p?.step === 'signup' && <LegalNotice action="createShop" />}
        <Link className="auth__gallery" href="/login">
          {t('continue.back')}
        </Link>
      </form>
    </div>
  );
}
