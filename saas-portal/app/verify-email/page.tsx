'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { api } from '../../lib/client';
import { takeToken } from '../../features/auth/lib/account';

/** Mở liên kết xác minh trong thư (T2): tự gửi mã một lần khi trang tải. */
export default function VerifyEmailPage() {
  const t = useTranslations('auth.verify');
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ok'; email: string } | { kind: 'error'; error: unknown }>({ kind: 'loading' });

  // Chỉ gửi một lần, kể cả khi React dev chạy effect hai lần.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = takeToken();
    if (!token) return setState({ kind: 'error', error: new Error(t('broken')) });
    api<{ email: string }>('/api/auth/verify', { method: 'POST', json: { token } })
      .then((r) => setState({ kind: 'ok', email: r.email }))
      .catch((error) => setState({ kind: 'error', error }));
  }, [t]);

  return (
    <div className="center">
      <div className="card auth">
        <ProductBrand />
        <h1>{t('title')}</h1>
        {state.kind === 'loading' && <p role="status">{t('busy')}</p>}
        {state.kind === 'ok' && (
          <div className="alert alert--ok" role="status">
            {t('done', { email: state.email })}
          </div>
        )}
        {state.kind === 'error' && (
          <>
            <ErrorBox error={state.error} />
            <p className="muted">{t('retry')}</p>
          </>
        )}
        {state.kind !== 'loading' && (
          <Link className="btn" href="/">
            {t('enter')}
          </Link>
        )}
      </div>
    </div>
  );
}
