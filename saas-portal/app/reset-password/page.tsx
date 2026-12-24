'use client';
import Link from 'next/link';
import { InputIcon } from '../../components/ui/InputIcon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { api } from '../../lib/client';
import { takeToken } from '../../features/auth/lib/account';
import { PasswordInput } from '../../components/ui/PasswordInput';

/** Đặt mật khẩu mới từ liên kết trong thư (T2). */
export default function ResetPasswordPage() {
  const t = useTranslations('auth.reset');
  const auth = useTranslations('auth');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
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
        <h1>{t('title')}</h1>
        {token === undefined ? (
          <p role="status">{common('loading')}</p>
        ) : done ? (
          <>
            <div className="alert alert--ok" role="status">
              {t('done')}
            </div>
            <Link className="btn" href="/login">
              {auth('signIn')}
            </Link>
          </>
        ) : !token ? (
          <>
            <div className="alert alert--error" role="alert">
              {t('broken')}
            </div>
            <Link className="btn" href="/forgot-password">
              {t('newLink')}
            </Link>
          </>
        ) : (
          <>
            <label className="field">
              <span>{t('password')}</span>
              <InputIcon icon="password">
                <PasswordInput name="password" placeholder={ex('newPassword')} required minLength={10} maxLength={200} autoComplete="new-password" disabled={busy} />
              </InputIcon>
              <small className="muted">{t('min')}</small>
            </label>
            <label className="field">
              <span>{t('confirm')}</span>
              <InputIcon icon="password">
                <PasswordInput name="confirm" placeholder={ex('passwordAgain')} required minLength={10} maxLength={200} autoComplete="new-password" disabled={busy} aria-invalid={mismatch} />
              </InputIcon>
              {mismatch && <small className="field-error">{t('mismatch')}</small>}
            </label>
            <ErrorBox error={error} />
            <button className="btn" disabled={busy}>
              {t(busy ? 'saving' : 'save')}
            </button>
            {error ? (
              <Link className="auth__gallery" href="/forgot-password">
                {t('newLink')}
              </Link>
            ) : null}
          </>
        )}
      </form>
    </div>
  );
}
