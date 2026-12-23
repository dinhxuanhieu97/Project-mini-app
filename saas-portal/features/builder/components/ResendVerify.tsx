'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { ErrorBox } from '../../../components/ui/ui';

/** Gửi lại thư xác minh ngay tại nút Xuất bản (S227). Đã xác minh rồi thì tải lại trang. */
export function ResendVerify() {
  const t = useTranslations('builder.verify');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<unknown>();

  async function resend() {
    setState('busy');
    setError(undefined);
    try {
      const r = await api<{ verified: boolean }>('/api/proxy/auth/email/resend', { method: 'POST' });
      if (r.verified) return window.location.reload();
      setState('sent');
    } catch (e) {
      setError(e);
      setState('idle');
    }
  }

  if (state === 'sent') return <span>{t('sent')}</span>;
  return (
    <>
      <button type="button" className="btn btn--ghost" onClick={resend} disabled={state === 'busy'}>
        {t(state === 'busy' ? 'sending' : 'resend')}
      </button>
      {error ? <ErrorBox error={error} /> : null}
    </>
  );
}
