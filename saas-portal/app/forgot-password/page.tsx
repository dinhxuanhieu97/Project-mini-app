'use client';
import Link from 'next/link';
import { InputIcon } from '../../components/ui/InputIcon';
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox, StatusNotice } from '../../components/ui/ui';
import { api } from '../../lib/client';

/** Quên mật khẩu (T2). Kết quả giống nhau dù email có tài khoản hay không. */
export default function ForgotPasswordPage() {
  const t = useTranslations('auth.forgot');
  const auth = useTranslations('auth');
  const ex = useTranslations('common.example');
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
        <h1>{t('title')}</h1>
        {sentTo ? (
          <>
            <div className="alert alert--ok" role="status">
              {t('sent', { email: sentTo })}
            </div>
            <StatusNotice>{resent && t('resent')}</StatusNotice>
            <ErrorBox error={error} />
            <button className="btn btn--ghost" disabled={busy}>
              {t(busy ? 'resending' : 'resend')}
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
              {t('other')}
            </button>
          </>
        ) : (
          <>
            <p className="muted">{t('intro')}</p>
            <label className="field">
              <span>{auth('email')}</span>
              <InputIcon icon="email">
                <input name="email" type="email" required placeholder={ex('email')} autoComplete="email" defaultValue={email} disabled={busy} />
              </InputIcon>
            </label>
            <ErrorBox error={error} />
            <button className="btn" disabled={busy}>
              {t(busy ? 'sending' : 'send')}
            </button>
          </>
        )}
        <Link className="auth__gallery" href="/login">
          {t('back')}
        </Link>
      </form>
    </div>
  );
}
