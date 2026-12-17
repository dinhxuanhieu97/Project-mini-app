'use client';
import Link from 'next/link';
import { InputIcon } from '../../components/ui/InputIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { api } from '../../lib/client';
import { takeToken } from '../../features/auth/lib/account';
import { PasswordInput } from '../../components/ui/PasswordInput';

/** Đặt mật khẩu mới từ liên kết trong thư (T2). */
export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [mismatch, setMismatch] = useState(false);
  const [done, setDone] = useState(false);

  // Ref giữ mã qua lần chạy effect thứ hai của React dev (lần đầu đã xóa mã khỏi URL).
  const taken = useRef<string | null>(undefined);
  useEffect(() => {
    if (taken.current === undefined) taken.current = takeToken();
    setToken(taken.current);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password') ?? '');
    if (password !== String(f.get('confirm') ?? '')) return setMismatch(true);
    setMismatch(false);
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/auth/reset', { method: 'POST', json: { token, password } });
      setDone(true);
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
        <h1>Đặt mật khẩu mới</h1>
        {token === undefined ? (
          <p role="status">Đang tải…</p>
        ) : done ? (
          <>
            <div className="alert alert--ok" role="status">
              Đã đặt mật khẩu mới. Các thiết bị đang đăng nhập đã bị đăng xuất.
            </div>
            <Link className="btn" href="/login">
              Đăng nhập
            </Link>
          </>
        ) : !token ? (
          <>
            <div className="alert alert--error" role="alert">
              Liên kết không đầy đủ. Hãy mở lại liên kết trong thư, hoặc yêu cầu liên kết mới.
            </div>
            <Link className="btn" href="/forgot-password">
              Yêu cầu liên kết mới
            </Link>
          </>
        ) : (
          <>
            <label className="field">
              <span>Mật khẩu mới</span>
              <InputIcon icon="password">
                <PasswordInput name="password" required minLength={10} maxLength={200} autoComplete="new-password" disabled={busy} />
              </InputIcon>
              <small className="muted">Tối thiểu 10 ký tự.</small>
            </label>
            <label className="field">
              <span>Nhập lại mật khẩu mới</span>
              <InputIcon icon="password">
                <PasswordInput name="confirm" required minLength={10} maxLength={200} autoComplete="new-password" disabled={busy} aria-invalid={mismatch} />
              </InputIcon>
              {mismatch && <small className="field-error">Hai mật khẩu chưa khớp.</small>}
            </label>
            <ErrorBox error={error} />
            <button className="btn" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu mật khẩu mới'}
            </button>
            {error ? (
              <Link className="auth__gallery" href="/forgot-password">
                Yêu cầu liên kết mới
              </Link>
            ) : null}
          </>
        )}
      </form>
    </div>
  );
}
