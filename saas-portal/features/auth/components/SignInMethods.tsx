'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { api } from '../../../lib/client';
import { ProviderIcon } from './ProviderIcon';
import { PROVIDER_NAME, errorText, isProvider, type Provider } from '../lib/oauth';
import { Loading } from '../../../components/ui/Loading';

interface Methods {
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  providers: { provider: Provider; linked: boolean; email: string | null }[];
}

/** Trang Cài đặt: nối, gỡ Google và Facebook; đặt mật khẩu cho tài khoản chưa có (BR-074). */
export function SignInMethods({ onReady }: { onReady: () => void }) {
  const t = useTranslations('auth.methods');
  const auth = useTranslations('auth');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
  const [m, setM] = useState<Methods>();
  const [active, setActive] = useState<Provider>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const [verified, setVerified] = useState(false);

  const load = () => api<Methods>('/api/proxy/auth/identities').then(setM).catch(setError);
  useEffect(() => {
    const url = new URL(window.location.href);
    const linked = url.searchParams.get('noi');
    const failed = errorText('link', url.searchParams.get('loi'), auth);
    if (isProvider(linked)) setDone(t('linkedDone', { provider: PROVIDER_NAME[linked] }));
    if (failed) setError(new Error(failed));
    if (linked !== null || failed) {
      url.searchParams.delete('noi');
      url.searchParams.delete('loi');
      window.history.replaceState(null, '', url.pathname + url.search);
    }
    void load().finally(onReady);
  }, [t, auth]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e);
      setVerified(false);
    } finally {
      setBusy(false);
    }
  }

  const link = (provider: Provider, password?: string) =>
    run(async () => {
      const { url } = await api<{ url: string }>('/api/auth/oauth/link', { method: 'POST', json: { provider, password } });
      window.location.assign(url);
    });

  const unlink = (provider: Provider, password?: string) =>
    run(async () => {
      await api('/api/proxy/auth/identities/remove', { method: 'POST', json: { provider, password } });
      setVerified(!!password);
      setActive(undefined);
      setDone(t('unlinkedDone', { provider: PROVIDER_NAME[provider] }));
      await load();
    });

  const setPassword = () =>
    run(async () => {
      await api('/api/auth/forgot', { method: 'POST', json: { email: m!.email } });
      setDone(t('passwordSent', { email: m!.email }));
    });

  if (!m) return error ? <LoadError error={error} /> : <Loading count={1} size="l" />;
  if (m.hasPassword && !m.providers.length) return null;
  const row = m.providers.find((p) => p.provider === active);

  function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!row) return;
    const password = m!.hasPassword ? String(new FormData(e.currentTarget).get('password') ?? '') : undefined;
    void (row.linked ? unlink(row.provider, password) : link(row.provider, password));
  }

  return (
    <section className="card stack">
      <div>
        <h2>{t('title')}</h2>
        <p className="muted">{t('intro')}</p>
      </div>
      <ul className="signin-list">
        <li className="signin-list__row">
          <span className="signin-list__text">
            <strong>{t('emailPassword')}</strong>
            <small>{m.hasPassword ? m.email : t(m.emailVerified ? 'noPassword' : 'noPasswordUnverified')}</small>
          </span>
          {!m.hasPassword && m.emailVerified && (
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={setPassword}>
              {t('setPassword')}
            </button>
          )}
        </li>
        {m.providers.map((p) => (
          <li className="signin-list__row" key={p.provider}>
            <ProviderIcon provider={p.provider} />
            <span className="signin-list__text">
              <strong>{PROVIDER_NAME[p.provider]}</strong>
              <small>{!p.linked ? t('notLinked') : p.email ? t('linkedAs', { email: p.email }) : t('linked')}</small>
            </span>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy}
              aria-label={t(p.linked ? 'unlinkOf' : 'linkOf', { provider: PROVIDER_NAME[p.provider] })}
              aria-expanded={active === p.provider}
              onClick={() => {
                setError(undefined);
                setDone(undefined);
                if (!p.linked && !m.hasPassword) void link(p.provider);
                else setActive(active === p.provider ? undefined : p.provider);
              }}
            >
              {t(p.linked ? 'unlink' : 'link')}
            </button>
          </li>
        ))}
      </ul>
      {row && (
        <form className="stack" onSubmit={confirm} key={row.provider} onChange={() => setVerified(false)}>
          <p>
            {t(row.linked ? 'askUnlink' : 'askLink', { provider: PROVIDER_NAME[row.provider] })}
          </p>
          {m.hasPassword && (
            <label className="field">
              <span>{auth('continue.portalPassword')}</span>
              <PasswordInput name="password" verified={verified} placeholder={ex('password')} required autoComplete="current-password" autoFocus />
            </label>
          )}
          <div className="actions">
            <button className={row.linked ? 'btn btn--danger' : 'btn'} disabled={busy}>
              {busy ? t('busy') : t(row.linked ? 'unlinkOf' : 'linkOf', { provider: PROVIDER_NAME[row.provider] })}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setActive(undefined)}>
              {common('cancel')}
            </button>
          </div>
        </form>
      )}
      <ErrorBox error={error} />
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
    </section>
  );
}
