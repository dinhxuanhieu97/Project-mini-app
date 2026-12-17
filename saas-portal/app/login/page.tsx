'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { ApiFail, api } from '../../lib/client';
import { afterLogin } from '../../features/templates/lib/templates';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { LegalNotice } from '../../components/ui/LegalPage';

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  /** Tài khoản đã bật 2FA: mật khẩu đúng thì hỏi thêm mã (API trả OTP_REQUIRED). */
  const [needOtp, setNeedOtp] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('che-do') === 'dang-ky') setMode('register');
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', json: Object.fromEntries(new FormData(e.currentTarget)) });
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
              <input name="name" required maxLength={120} autoComplete="name" />
            </label>
            <label className="field">
              <span>Tên cửa hàng</span>
              <input name="shopName" required maxLength={120} />
            </label>
          </>
        )}
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label className="field">
          <span>Mật khẩu</span>
          <PasswordInput name="password" required minLength={mode === 'register' ? 10 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {mode === 'login' && needOtp && (
          <label className="field">
            <span>Mã 6 số trong ứng dụng xác thực</span>
            <input name="otp" autoComplete="one-time-code" maxLength={9} required autoFocus />
            <small className="muted">Mất điện thoại? Nhập một mã dự phòng dạng xxxx-xxxx.</small>
          </label>
        )}
        {mode === 'login' && (
          <Link className="auth__forgot" href="/forgot-password">
            Quên mật khẩu?
          </Link>
        )}
        <ErrorBox error={error} />
        <button className="btn" disabled={busy}>
          {busy ? 'Đang gửi…' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
        </button>
        {mode === 'register' && <LegalNotice />}
        <button
          type="button"
          className="btn btn--link"
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(undefined);
            setNeedOtp(false);
          }}
        >
          {mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}
        </button>
        <Link className="auth__gallery" href="/kho-mau">
          Xem Kho mẫu
        </Link>
      </form>
    </div>
  );
}
