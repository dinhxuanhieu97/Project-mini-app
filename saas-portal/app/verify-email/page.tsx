'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ProductBrand } from '../../components/ui/ProductBrand';
import { ErrorBox } from '../../components/ui/ui';
import { api } from '../../lib/client';
import { takeToken } from '../../features/auth/lib/account';

/** Mở liên kết xác minh trong thư (T2): tự gửi mã một lần khi trang tải. */
export default function VerifyEmailPage() {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ok'; email: string } | { kind: 'error'; error: unknown }>({ kind: 'loading' });

  // Chỉ gửi một lần, kể cả khi React dev chạy effect hai lần.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = takeToken();
    if (!token) return setState({ kind: 'error', error: new Error('Liên kết không đầy đủ. Hãy mở lại liên kết trong thư.') });
    api<{ email: string }>('/api/auth/verify', { method: 'POST', json: { token } })
      .then((r) => setState({ kind: 'ok', email: r.email }))
      .catch((error) => setState({ kind: 'error', error }));
  }, []);

  return (
    <div className="center">
      <div className="card auth">
        <ProductBrand />
        <h1>Xác minh email</h1>
        {state.kind === 'loading' && <p role="status">Đang xác minh…</p>}
        {state.kind === 'ok' && (
          <div className="alert alert--ok" role="status">
            Đã xác minh {state.email}.
          </div>
        )}
        {state.kind === 'error' && (
          <>
            <ErrorBox error={state.error} />
            <p className="muted">Đăng nhập Portal rồi bấm "Gửi lại thư xác minh" để nhận liên kết mới.</p>
          </>
        )}
        {state.kind !== 'loading' && (
          <Link className="btn" href="/">
            Vào Portal
          </Link>
        )}
      </div>
    </div>
  );
}
