'use client';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { ErrorBox } from '../../../components/ui/ui';
import { ApiFail, api } from '../../../lib/client';
import { SHOP_KEY } from '../../../lib/session-keys';
import { takeToken } from '../../auth/lib/account';
import { ROLE_LABEL, type Role } from '../lib/members';
import { LegalNotice } from '../../../components/ui/LegalPage';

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
    const t = takeToken();
    if (!t) return setError(new Error('Liên kết không đầy đủ. Hãy mở lại liên kết trong thư mời.'));
    setToken(t);
    Promise.all([api<Preview>('/api/auth/invite-preview', { method: 'POST', json: { token: t } }), currentEmail()])
      .then(([p, email]) => {
        setPreview(p);
        setSignedIn(email);
      })
      .catch(setError);
  }, []);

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
        <h1>Lời mời tham gia cửa hàng</h1>
        {!preview && !error && <p role="status">Đang mở lời mời…</p>}
        {preview && (
          <p>
            Bạn được mời tham gia <strong>{preview.shopName}</strong> với vai trò <strong>{ROLE_LABEL[preview.role]}</strong>. Lời mời gửi tới{' '}
            <strong>{preview.email}</strong>.
          </p>
        )}
        <ErrorBox error={error} />

        {preview && signedIn === preview.email && (
          <button type="button" className="btn" onClick={accept} disabled={busy}>
            {busy ? 'Đang nhận…' : 'Nhận lời mời'}
          </button>
        )}

        {preview && signedIn && signedIn !== preview.email && (
          <div className="alert alert--warn">
            Bạn đang đăng nhập bằng {signedIn}. Đăng xuất để nhận lời mời bằng {preview.email}.
            <div className="actions">
              <button type="button" className="btn btn--ghost" onClick={logout}>
                Đăng xuất
              </button>
            </div>
          </div>
        )}

        {preview && signedIn === null && preview.hasAccount && (
          <form className="stack" onSubmit={login}>
            <label className="field">
              <span>Mật khẩu của {preview.email}</span>
              <InputIcon icon="password">
                <PasswordInput name="password" required autoComplete="current-password" />
              </InputIcon>
            </label>
            {needOtp && (
              <label className="field">
                <span>Mã 6 số trong ứng dụng xác thực (hoặc mã dự phòng)</span>
                <InputIcon icon="otp">
                  <input name="otp" autoComplete="one-time-code" maxLength={9} required autoFocus />
                </InputIcon>
              </label>
            )}
            <button className="btn" disabled={busy}>
              {busy ? 'Đang đăng nhập…' : 'Đăng nhập và nhận lời mời'}
            </button>
            <Link className="auth__forgot" href="/forgot-password">
              Quên mật khẩu?
            </Link>
            <p className="muted">
              Bạn vẫn vào bằng Google hoặc Facebook? <Link href="/login">Đăng nhập</Link> trước, rồi mở lại liên kết trong thư mời.
            </p>
          </form>
        )}

        {preview && signedIn === null && !preview.hasAccount && (
          <form className="stack" onSubmit={register}>
            <label className="field">
              <span>Tên của bạn</span>
              <InputIcon icon="user">
                <input name="name" required maxLength={120} autoComplete="name" />
              </InputIcon>
            </label>
            <label className="field">
              <span>Mật khẩu (tối thiểu 10 ký tự)</span>
              <InputIcon icon="password">
                <PasswordInput name="password" required minLength={10} autoComplete="new-password" />
              </InputIcon>
            </label>
            <button className="btn" disabled={busy}>
              {busy ? 'Đang tạo…' : 'Tạo tài khoản và nhận lời mời'}
            </button>
            <LegalNotice action="tạo tài khoản" />
          </form>
        )}

        {error !== undefined && !preview && (
          <Link className="btn" href="/login">
            Đến trang đăng nhập
          </Link>
        )}
      </div>
    </div>
  );
}
