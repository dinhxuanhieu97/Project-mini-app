'use client';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { ErrorBox } from '../../../components/ui/ui';
import { ApiFail, api } from '../../../lib/client';
import { SHOP_KEY } from '../../../lib/session-keys';
import { takeToken } from '../../auth/lib/account';
import type { Role } from '../lib/members';
import { LegalNotice } from '../../../components/ui/LegalNotice';

interface Preview {
  shopName: string;
  email: string;
  role: Role;
  hasAccount: boolean;
}

/** Thử đọc phiên hiện tại mà không bị đẩy sang trang đăng nhập khi chưa đăng nhập. */
async function currentEmail(): Promise<string | null> {
  const r = await fetch('/api/proxy/auth/me').catch(() => null);
  if (!r?.ok) return null;
  return ((await r.json()) as { user: { email: string } }).user.email;
}

/** Mở liên kết mời trong thư (T5, S14): xem lời mời → nhận bằng phiên hiện tại, đăng nhập hoặc đăng ký. */
export function InviteAccept() {
  const t = useTranslations('members.join');
  const shell = useTranslations('shell');
  const ex = useTranslations('common.example');
  const [token, setToken] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [signedIn, setSignedIn] = useState<string | null>();
  const [needOtp, setNeedOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const found = takeToken();
    if (!found) return setError(new Error(t('broken')));
    setToken(found);
    Promise.all([api<Preview>('/api/auth/invite-preview', { method: 'POST', json: { token: found } }), currentEmail()])
      .then(([p, email]) => {
        setPreview(p);
        setSignedIn(email);
      })
      .catch(setError);
  }, [t]);

  async function enter(merchantId: string) {
    localStorage.setItem(SHOP_KEY, merchantId);
    window.location.replace('/');
  }

  async function accept() {
    setBusy(true);
    setError(undefined);
    try {
      const shop = await api<{ id: string }>('/api/proxy/auth/invites/accept', { method: 'POST', json: { token } });
      await enter(shop.id);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/auth/login', { method: 'POST', json: { email: preview!.email, password: f.password, ...(f.otp ? { otp: f.otp } : {}) } });
      await accept();
    } catch (err) {
      if (err instanceof ApiFail && err.code === 'OTP_REQUIRED') setNeedOtp(true);
      else setError(err);
      setBusy(false);
    }
  }

  async function register(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ merchants: { id: string }[] }>('/api/auth/register', {
        method: 'POST',
        json: { email: preview!.email, name: f.name, password: f.password, inviteToken: token },
      });
      await enter(r.merchants[0]!.id);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setSignedIn(null);
  }

  return (
    <div className="center">
      <div className="card auth">
        <ProductBrand />
        <h1>{t('title')}</h1>
        {!preview && !error && <p role="status">{t('opening')}</p>}
        {preview && (
          <p>
            {t.rich('intro', { b: (text: ReactNode) => <strong>{text}</strong>, shop: preview.shopName, role: shell(`role.${preview.role}`), email: preview.email })}
          </p>
        )}
        <ErrorBox error={error} />

        {preview && signedIn === preview.email && (
          <button type="button" className="btn" onClick={accept} disabled={busy}>
            {t(busy ? 'accepting' : 'accept')}
          </button>
        )}

        {preview && signedIn && signedIn !== preview.email && (
          <div className="alert alert--warn">
            {t('wrongAccount', { current: signedIn, email: preview.email })}
            <div className="actions">
              <button type="button" className="btn btn--ghost" onClick={logout}>
                {t('signOut')}
              </button>
            </div>
          </div>
        )}

        {preview && signedIn === null && preview.hasAccount && (
          <form className="stack" onSubmit={login}>
            <label className="field">
              <span>{t('passwordOf', { email: preview.email })}</span>
              <InputIcon icon="password">
                <PasswordInput name="password" placeholder={ex('password')} required autoComplete="current-password" />
              </InputIcon>
            </label>
            {needOtp && (
              <label className="field">
                <span>{t('otp')}</span>
                <InputIcon icon="otp">
                  <input name="otp" placeholder={ex('otp')} autoComplete="one-time-code" maxLength={9} required autoFocus />
                </InputIcon>
              </label>
            )}
            <button className="btn" disabled={busy}>
              {t(busy ? 'signingIn' : 'signInAccept')}
            </button>
            <Link className="auth__forgot" href="/forgot-password">
              {t('forgot')}
            </Link>
            <p className="muted">
              {t.rich('social', { login: (text: ReactNode) => <Link href="/login">{text}</Link> })}
            </p>
          </form>
        )}

        {preview && signedIn === null && !preview.hasAccount && (
          <form className="stack" onSubmit={register}>
            <label className="field">
              <span>{t('yourName')}</span>
              <InputIcon icon="user">
                <input name="name" placeholder={ex('personName')} required maxLength={120} autoComplete="name" />
              </InputIcon>
            </label>
            <label className="field">
              <span>{t('newPassword')}</span>
              <InputIcon icon="password">
                <PasswordInput name="password" placeholder={ex('newPassword')} required minLength={10} autoComplete="new-password" />
              </InputIcon>
            </label>
            <button className="btn" disabled={busy}>
              {t(busy ? 'creating' : 'createAccept')}
            </button>
            <LegalNotice action="createAccount" />
          </form>
        )}

        {error !== undefined && !preview && (
          <Link className="btn" href="/login">
            {t('toLogin')}
          </Link>
        )}
      </div>
    </div>
  );
}
