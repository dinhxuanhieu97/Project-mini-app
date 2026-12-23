'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { ProviderIcon } from './ProviderIcon';
import { PROVIDER_NAME, type Provider } from '../lib/oauth';
import { api } from '../../../lib/client';

/** Đường kẻ "Hoặc đăng nhập với" và các nút Google, Facebook. Chưa bật nhà cung cấp nào thì không hiện gì. */
export function SocialButtons({ providers, label, remember, onError }: { providers: Provider[]; label: string; remember: () => boolean; onError: (e: unknown) => void }) {
  const t = useTranslations('auth.login');
  const [opening, setOpening] = useState<Provider>();

  useEffect(() => {
    // Bấm Quay lại từ trang Google: trình duyệt dựng lại nguyên trang cũ, nút phải bấm được tiếp.
    const reset = () => setOpening(undefined);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  if (!providers.length) return null;

  async function open(provider: Provider) {
    setOpening(provider);
    onError(undefined);
    try {
      const next = new URLSearchParams(window.location.search).get('tiep') ?? undefined;
      const { url } = await api<{ url: string }>('/api/auth/oauth/start', { method: 'POST', json: { provider, remember: remember(), next } });
      window.location.assign(url);
    } catch (e) {
      onError(e);
      setOpening(undefined);
    }
  }

  return (
    <>
      <div className="auth__or">{label}</div>
      <div className="auth__social">
        {providers.map((p) => (
          <button key={p} type="button" className="btn-social" disabled={!!opening} aria-busy={opening === p} onClick={() => void open(p)}>
            <ProviderIcon provider={p} />
            {opening === p ? t('opening') : PROVIDER_NAME[p]}
          </button>
        ))}
      </div>
    </>
  );
}
