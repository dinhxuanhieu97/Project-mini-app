'use client';
import Link from 'next/link';
import { InputIcon } from '../../components/ui/InputIcon';
import { useState, type FormEvent } from 'react';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox, StatusNotice } from '../../components/ui/ui';
import { api } from '../../lib/client';

/** Quên mật khẩu (T2). Kết quả giống nhau dù email có tài khoản hay không. */
export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [sentTo, setSentTo] = useState<string>();
  const [email, setEmail] = useState('');
  const [resent, setResent] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Màn đã gửi không còn ô email: nút "Gửi lại thư" gửi tiếp tới địa chỉ vừa dùng.
    const email = sentTo ?? String(new FormData(e.currentTarget).get('email') ?? '').trim();
    setEmail(email);
    setBusy(true);
    setError(undefined);
    setResent(false);
    try {
      await api('/api/auth/forgot', { method: 'POST', json: { email } });
      setResent(!!sentTo);
      setSentTo(email);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit} method="post">
        <ProductBrand />
        <h1>Quên mật khẩu</h1>
        {sentTo ? (
          <>
            <div className="alert alert--ok" role="status">
              Nếu {sentTo} có tài khoản, thư đặt lại mật khẩu sẽ tới trong vài phút. Kiểm tra hộp thư, cả mục thư rác. Liên kết dùng được 30 phút.
            </div>
            <StatusNotice>{resent && 'Đã yêu cầu gửi lại. Thư mới sẽ thay thư trước, hãy mở thư mới nhất.'}</StatusNotice>
            <ErrorBox error={error} />
            <button className="btn btn--ghost" disabled={busy}>
              {busy ? 'Đang gửi lại…' : 'Gửi lại thư'}
            </button>
            <button
              type="button"
              className="btn btn--link"
              disabled={busy}
              onClick={() => {
                setSentTo(undefined);
                setError(undefined);
                setResent(false);
              }}
            >
              Nhập email khác
            </button>
          </>
        ) : (
          <>
            <p className="muted">Nhập email đăng nhập. Chúng tôi gửi liên kết để bạn đặt mật khẩu mới.</p>
            <label className="field">
              <span>Email</span>
              <InputIcon icon="email">
                <input name="email" type="email" required autoComplete="email" defaultValue={email} disabled={busy} />
              </InputIcon>
            </label>
            <ErrorBox error={error} />
            <button className="btn" disabled={busy}>
              {busy ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
            </button>
          </>
        )}
        <Link className="auth__gallery" href="/login">
          Quay lại đăng nhập
        </Link>
      </form>
    </div>
  );
}
