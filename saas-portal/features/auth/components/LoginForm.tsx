'use client';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { ErrorBox } from '../../../components/ui/ui';
import { ApiFail, api } from '../../../lib/client';
import { fetchSignedIn } from '../../templates/lib/signed-in';
import { afterLogin } from '../../templates/lib/templates';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LocaleSwitch } from '../../../components/ui/LocaleSwitch';
import { LegalNotice } from '../../../components/ui/LegalNotice';
import { LOGIN_DRAFT_KEY, LOGIN_EMAIL_KEY } from '../../../lib/session-keys';
import { SocialButtons } from './SocialButtons';
import { draftOf, readDraft, type LoginDraft } from '../lib/login-draft';
import { errorText, type Provider } from '../lib/oauth';
import { watchSignedIn } from '../lib/watch-signed-in';

/** Đã đăng nhập xong hoặc đang có phiên: về nơi `tiep` chỉ, địa chỉ lạ thì về Tổng quan. */
const enter = () => window.location.replace(afterLogin(new URLSearchParams(window.location.search).get('tiep')));

export function LoginForm({ providers }: { providers: Provider[] }) {
  const t = useTranslations('auth');
  const ex = useTranslations('common.example');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  /** Tài khoản đã bật 2FA: mật khẩu đúng thì hỏi thêm mã (API trả OTP_REQUIRED). */
  const [needOtp, setNeedOtp] = useState(false);
  const [remember, setRemember] = useState(true);
  const [draft, setDraft] = useState<LoginDraft>();
  const form = useRef<HTMLFormElement>(null);
  const email = useRef<HTMLInputElement>(null);
  /** Đang hỏi phiên đăng nhập: chỉ hiện logo, để người đã đăng nhập không thấy form nháy qua. */
  const [checking, setChecking] = useState(true);

  useEffect(
    () =>
      watchSignedIn({
        win: window,
        doc: document,
        check: () => fetchSignedIn(),
        signedIn: () => {
          setChecking(true);
          enter();
        },
        signedOut: () => setChecking(false),
      }),
    [],
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('che-do') === 'dang-ky') setMode('register');
    const code = url.searchParams.get('loi');
    if (code) {
      // Người dùng tự bấm Hủy ở Google, Facebook thì không báo gì: đó không phải lỗi.
      const failed = errorText('login', code, t);
      if (failed) setError(new Error(failed));
      // Tải lại trang thì không báo lại lỗi cũ.
      url.searchParams.delete('loi');
      window.history.replaceState(null, '', url.pathname + url.search);
    }
    // Vừa đổi ngôn ngữ: lấy lại chữ đang gõ dở. Đọc xong xóa để lần vào sau không gặp chữ cũ.
    const kept = readDraft(sessionStorage.getItem(LOGIN_DRAFT_KEY));
    sessionStorage.removeItem(LOGIN_DRAFT_KEY);
    if (kept) {
      setDraft(kept);
      setMode(kept.mode);
      setRemember(kept.remember);
    }
    const saved = kept ? kept.email : localStorage.getItem(LOGIN_EMAIL_KEY);
    if (saved && email.current && !email.current.value) email.current.value = saved;
  }, [t]);

  const keepDraft = () => form.current && sessionStorage.setItem(LOGIN_DRAFT_KEY, JSON.stringify(draftOf(mode, remember, new FormData(form.current))));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', json: mode === 'login' ? { ...fields, remember } : fields });
      if (mode === 'login' && !remember) localStorage.removeItem(LOGIN_EMAIL_KEY);
      else localStorage.setItem(LOGIN_EMAIL_KEY, String(fields.email));
      enter();
    } catch (err) {
      if (mode === 'login' && err instanceof ApiFail && err.code === 'OTP_REQUIRED') setNeedOtp(true);
      else setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form ref={form} className={checking ? 'card auth auth--checking' : 'card auth'} onSubmit={submit} method="post">
        <ProductBrand />
        <h1>{t(mode === 'login' ? 'signIn' : 'createShop')}</h1>
        {mode === 'register' && (
          <>
            <label className="field">
              <span>{t('yourName')}</span>
              <InputIcon icon="user">
                <input name="name" placeholder={ex('personName')} required maxLength={120} autoComplete="name" defaultValue={draft?.name} />
              </InputIcon>
            </label>
            <label className="field">
              <span>{t('shopName')}</span>
              <InputIcon icon="shop">
                <input name="shopName" placeholder={ex('shopName')} required maxLength={120} defaultValue={draft?.shopName} />
              </InputIcon>
            </label>
          </>
        )}
        <label className="field">
          <span>{t('email')}</span>
          <InputIcon icon="email">
            <input ref={email} name="email" type="email" placeholder={ex('email')} required autoComplete="username" />
          </InputIcon>
        </label>
        <label className="field">
          <span>{t('password')}</span>
          <InputIcon icon="password">
            <PasswordInput name="password" placeholder={ex(mode === 'login' ? 'password' : 'newPassword')} required minLength={mode === 'register' ? 10 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </InputIcon>
        </label>
        {mode === 'login' && needOtp && (
          <label className="field">
            <span>{t('otp')}</span>
            <InputIcon icon="otp">
              <input name="otp" placeholder={ex('otp')} autoComplete="one-time-code" maxLength={9} required autoFocus />
            </InputIcon>
            <small className="muted">{t('otpHint')}</small>
          </label>
        )}
        {mode === 'login' && (
          <div className="auth__row">
            <label className="check auth__remember">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {t('login.remember')}
            </label>
            <Link className="auth__forgot" href="/forgot-password">
              {t('forgotLink')}
            </Link>
          </div>
        )}
        <ErrorBox error={error} />
        <button className="btn" disabled={busy}>
          {t(busy ? 'sending' : mode === 'login' ? 'signIn' : 'register')}
        </button>
        {mode === 'register' && <LegalNotice />}
        <SocialButtons providers={providers} label={t(mode === 'login' ? 'login.orSignIn' : 'login.orRegister')} remember={() => mode === 'register' || remember} onError={setError} />
        <p className="auth__switch">
          {t(mode === 'login' ? 'login.noAccount' : 'login.hasAccount')}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError(undefined);
              setNeedOtp(false);
            }}
          >
            {t(mode === 'login' ? 'login.registerNow' : 'signIn')}
          </button>
        </p>
        <Link className="auth__gallery" href="/kho-mau">
          {t('login.templates')}
        </Link>
        <LocaleSwitch keep={keepDraft} />
      </form>
    </div>
  );
}
