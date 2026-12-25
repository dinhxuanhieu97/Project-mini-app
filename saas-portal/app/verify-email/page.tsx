'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { InputIcon } from '../../components/ui/InputIcon';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { api } from '../../lib/client';
import { takeToken } from '../../features/auth/lib/account';

type Answer = { email: string; verified: true } | { email: string; verified: false; needs: 'password' | 'login' };
type State = { kind: 'loading' } | { kind: 'ok' | 'password' | 'login'; email: string } | { kind: 'error'; error: unknown };

/**
 * Mở liên kết xác minh trong thư (T2): tự gửi mã một lần khi trang tải. Đang đăng nhập đúng tài khoản thì xong ngay;
 * mở ở máy khác thì hỏi mật khẩu, để không ai xác minh hộ tài khoản do người khác lập bằng email của mình.
 */
export default function VerifyEmailPage() {
  const t = useTranslations('auth.verify');
  const auth = useTranslations('auth');
  const ex = useTranslations('common.example');
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<unknown>();

  // Chỉ gửi một lần, kể cả khi React dev chạy effect hai lần. Giữ mã lại cho bước nhập mật khẩu.
  const started = useRef(false);
  const token = useRef<string | null>(null);
  const send = (password?: string) =>
    api<Answer>('/api/auth/verify', { method: 'POST', json: { token: token.current, password } }).then((r) => setState({ kind: r.verified ? 'ok' : r.needs, email: r.email }));

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    token.current = takeToken();
    if (!token.current) return setState({ kind: 'error', error: new Error(t('broken')) });
    send().catch((error) => setState({ kind: 'error', error }));
  }, [t]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password') ?? '');
    setBusy(true);
    setWrong(undefined);
    await send(password).catch(setWrong);
    setBusy(false);
  }

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit} method="post">
        <ProductBrand />
        <h1>{t('title')}</h1>
        {state.kind === 'loading' && <p role="status">{t('busy')}</p>}
        {state.kind === 'ok' && (
          <div className="alert alert--ok" role="status">
            {t('done', { email: state.email })}
          </div>
        )}
        {state.kind === 'password' && (
          <>
            <p>{t('askPassword', { email: state.email })}</p>
            <label className="field">
              <span>{auth('password')}</span>
              <InputIcon icon="password">
                <PasswordInput name="password" placeholder={ex('password')} required maxLength={200} autoComplete="current-password" disabled={busy} />
              </InputIcon>
            </label>
            <ErrorBox error={wrong} />
            <button className="btn" disabled={busy}>
              {t(busy ? 'busy' : 'confirm')}
            </button>
            <p className="muted">{t('notMe')}</p>
            <Link className="auth__gallery" href="/forgot-password">
              {t('reset')}
            </Link>
          </>
        )}
        {state.kind === 'login' && <p>{t('askLogin', { email: state.email })}</p>}
        {state.kind === 'error' && (
          <>
            <ErrorBox error={state.error} />
            <p className="muted">{t('retry')}</p>
          </>
        )}
        {(state.kind === 'ok' || state.kind === 'error') && (
          <Link className="btn" href="/">
            {t('enter')}
          </Link>
        )}
        {state.kind === 'login' && (
          <Link className="btn" href="/login">
            {auth('signIn')}
          </Link>
        )}
      </form>
    </div>
  );
}
