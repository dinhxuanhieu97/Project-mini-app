'use client';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useState, type FormEvent } from 'react';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { ErrorBox } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LegalNotice } from '../../../components/ui/LegalPage';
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

const OTP_FIELD = (
  <label className="field">
    <span>Mã 6 số trong ứng dụng xác thực</span>
    <InputIcon icon="otp">
      <input name="otp" autoComplete="one-time-code" maxLength={9} required autoFocus />
    </InputIcon>
    <small className="muted">Mất điện thoại? Nhập một mã dự phòng dạng xxxx-xxxx.</small>
  </label>
);

/** Bước còn lại sau khi Google/Facebook xác nhận: đặt tên cửa hàng, nối tài khoản cũ, hoặc nhập mã 2FA. */
export function ContinueLogin() {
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
        if (templateSlug) sessionStorage.setItem(FLASH_KEY, 'Đã tạo cửa hàng. Sửa nội dung rồi bấm Xuất bản.');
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

  const name = p ? PROVIDER_NAME[p.provider] : '';
  return (
    <div className="center">
      <form className="card auth" onSubmit={submit} method="post">
        <ProductBrand />
        <h1>{!p ? 'Đăng nhập' : p.step === 'signup' ? 'Tạo cửa hàng' : p.step === 'password' ? `Nối ${name} với tài khoản của bạn` : 'Nhập mã xác thực'}</h1>
        {!p && !error && <p role="status">Đang tải…</p>}

        {p?.step === 'signup' && (
          <>
            <p className="muted">
              {name} đã xác nhận{p.email ? <> <strong className="auth__email">{p.email}</strong></> : ''}. Còn một bước: đặt tên cửa hàng.
            </p>
            <label className="field">
              <span>Tên cửa hàng</span>
              <InputIcon icon="shop">
                <input name="shopName" required maxLength={120} placeholder="Ví dụ: Tiệm Hoa Mộc" autoFocus />
              </InputIcon>
            </label>
            <label className="field">
              <span>Tên của bạn</span>
              <InputIcon icon="user">
                <input name="name" required maxLength={120} autoComplete="name" defaultValue={p.name ?? ''} />
              </InputIcon>
            </label>
            {!p.email && (
              <label className="field">
                <span>Email</span>
                <InputIcon icon="email">
                  <input name="email" type="email" required autoComplete="email" />
                </InputIcon>
                <small className="muted">{name} không gửi email của bạn. Cần email để nhận thư của cửa hàng và lấy lại tài khoản.</small>
              </label>
            )}
          </>
        )}

        {p?.step === 'password' && (
          <>
            <p className="muted">
              Email <strong className="auth__email">{p.email}</strong> đã có tài khoản Mini App Portal. Nhập mật khẩu Portal một lần để nối; lần sau bấm {name} là vào.
            </p>
            <input className="sr-only" name="" type="email" autoComplete="username" defaultValue={p.email ?? ''} tabIndex={-1} aria-hidden="true" readOnly />
            <label className="field">
              <span>Mật khẩu Mini App Portal</span>
              <InputIcon icon="password">
                <PasswordInput name="password" required autoComplete="current-password" />
              </InputIcon>
            </label>
            {needOtp && OTP_FIELD}
            <Link className="auth__forgot" href="/forgot-password">
              Quên hoặc chưa từng đặt mật khẩu?
            </Link>
          </>
        )}

        {p?.step === 'otp' && (
          <>
            <p className="muted">{name} đã xác nhận. Tài khoản của bạn bật xác thực 2 lớp nên cần thêm mã.</p>
            {OTP_FIELD}
          </>
        )}

        <ErrorBox error={error} />
        {p && (
          <button className="btn" disabled={busy}>
            {busy ? 'Đang gửi…' : p.step === 'signup' ? 'Tạo cửa hàng' : p.step === 'password' ? 'Nối và đăng nhập' : 'Đăng nhập'}
          </button>
        )}
        {p?.step === 'signup' && <LegalNotice action="tạo cửa hàng" />}
        <Link className="auth__gallery" href="/login">
          Quay lại trang đăng nhập
        </Link>
      </form>
    </div>
  );
}
