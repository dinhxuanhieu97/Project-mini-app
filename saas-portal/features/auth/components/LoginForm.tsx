'use client';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { ErrorBox } from '../../../components/ui/ui';
import { ApiFail, api } from '../../../lib/client';
import { afterLogin } from '../../templates/lib/templates';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LegalNotice } from '../../../components/ui/LegalPage';
import { LOGIN_EMAIL_KEY } from '../../../lib/session-keys';
import { SocialButtons } from './SocialButtons';
import { errorText, type Provider } from '../lib/oauth';

export function LoginForm({ providers }: { providers: Provider[] }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  /** Tài khoản đã bật 2FA: mật khẩu đúng thì hỏi thêm mã (API trả OTP_REQUIRED). */
  const [needOtp, setNeedOtp] = useState(false);
  const [remember, setRemember] = useState(true);
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('che-do') === 'dang-ky') setMode('register');
    const code = url.searchParams.get('loi');
    if (code) {
      // Người dùng tự bấm Hủy ở Google, Facebook thì không báo gì: đó không phải lỗi.
      const failed = errorText('login', code);
      if (failed) setError(new Error(failed));
      // Tải lại trang thì không báo lại lỗi cũ.
      url.searchParams.delete('loi');
      window.history.replaceState(null, '', url.pathname + url.search);
    }
    const saved = localStorage.getItem(LOGIN_EMAIL_KEY);
    if (saved && email.current && !email.current.value) email.current.value = saved;
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', json: mode === 'login' ? { ...fields, remember } : fields });
      if (mode === 'login' && !remember) localStorage.removeItem(LOGIN_EMAIL_KEY);
      else localStorage.setItem(LOGIN_EMAIL_KEY, String(fields.email));
      window.location.replace(afterLogin(new URLSearchParams(window.location.search).get('tiep')));
    } catch (err) {
      if (mode === 'login' && err instanceof ApiFail && err.code === 'OTP_REQUIRED') setNeedOtp(true);
      else setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit} method="post">
        <ProductBrand />
        <h1>{mode === 'login' ? 'Đăng nhập' : 'Tạo cửa hàng'}</h1>
        {mode === 'register' && (
          <>
            <label className="field">
              <span>Tên của bạn</span>
              <InputIcon icon="user">
                <input name="name" required maxLength={120} autoComplete="name" />
              </InputIcon>
            </label>
            <label className="field">
              <span>Tên cửa hàng</span>
              <InputIcon icon="shop">
                <input name="shopName" required maxLength={120} />
              </InputIcon>
            </label>
          </>
        )}
        <label className="field">
          <span>Email</span>
          <InputIcon icon="email">
            <input ref={email} name="email" type="email" required autoComplete="username" />
          </InputIcon>
        </label>
        <label className="field">
          <span>Mật khẩu</span>
          <InputIcon icon="password">
            <PasswordInput name="password" required minLength={mode === 'register' ? 10 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </InputIcon>
        </label>
        {mode === 'login' && needOtp && (
          <label className="field">
            <span>Mã 6 số trong ứng dụng xác thực</span>
            <InputIcon icon="otp">
              <input name="otp" autoComplete="one-time-code" maxLength={9} required autoFocus />
            </InputIcon>
            <small className="muted">Mất điện thoại? Nhập một mã dự phòng dạng xxxx-xxxx.</small>
          </label>
        )}
        {mode === 'login' && (
          <div className="auth__row">
            <label className="check auth__remember">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              Ghi nhớ tài khoản
            </label>
            <Link className="auth__forgot" href="/forgot-password">
              Quên mật khẩu?
            </Link>
          </div>
        )}
        <ErrorBox error={error} />
        <button className="btn" disabled={busy}>
          {busy ? 'Đang gửi…' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
        </button>
        {mode === 'register' && <LegalNotice />}
        <SocialButtons providers={providers} label={mode === 'login' ? 'Hoặc đăng nhập với' : 'Hoặc đăng ký với'} remember={() => mode === 'register' || remember} onError={setError} />
        <p className="auth__switch">
          {mode === 'login' ? 'Bạn chưa có tài khoản?' : 'Bạn đã có tài khoản?'}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError(undefined);
              setNeedOtp(false);
            }}
          >
            {mode === 'login' ? 'Đăng ký ngay' : 'Đăng nhập'}
          </button>
        </p>
        <Link className="auth__gallery" href="/kho-mau">
          Xem Kho mẫu
        </Link>
      </form>
    </div>
  );
}
