'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { api } from '../../lib/client';

/** Quên mật khẩu (T2). Kết quả giống nhau dù email có tài khoản hay không. */
export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [sentTo, setSentTo] = useState<string>();
  const [email, setEmail] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    setEmail(email);
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/auth/forgot', { method: 'POST', json: { email } });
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
            <button type="button" className="btn btn--ghost" onClick={() => setSentTo(undefined)}>
              Chưa nhận được thư? Gửi lại
            </button>
          </>
        ) : (
          <>
            <p className="muted">Nhập email đăng nhập. Chúng tôi gửi liên kết để bạn đặt mật khẩu mới.</p>
            <label className="field">
              <span>Email</span>
              <input name="email" type="email" required autoComplete="email" defaultValue={email} disabled={busy} />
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
