'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { api } from '../../../lib/client';
import { ProviderIcon } from './ProviderIcon';
import { PROVIDER_NAME, errorText, isProvider, type Provider } from '../lib/oauth';

interface Methods {
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  providers: { provider: Provider; linked: boolean; email: string | null }[];
}

/** Trang Cài đặt: nối, gỡ Google và Facebook; đặt mật khẩu cho tài khoản chưa có (BR-074). */
export function SignInMethods() {
  const [m, setM] = useState<Methods>();
  const [active, setActive] = useState<Provider>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState<string>();

  const load = () => api<Methods>('/api/proxy/auth/identities').then(setM).catch(setError);
  useEffect(() => {
    const url = new URL(window.location.href);
    const linked = url.searchParams.get('noi');
    const failed = errorText('link', url.searchParams.get('loi'));
    if (isProvider(linked)) setDone(`Đã nối ${PROVIDER_NAME[linked]}. Lần sau bấm ${PROVIDER_NAME[linked]} ở trang đăng nhập là vào.`);
    if (failed) setError(new Error(failed));
    if (linked !== null || failed) {
      url.searchParams.delete('noi');
      url.searchParams.delete('loi');
      window.history.replaceState(null, '', url.pathname + url.search);
    }
    void load();
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    setDone(undefined);
    try {
      await fn();
    } catch (e) {
      setError(e);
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
      setActive(undefined);
      setDone(`Đã gỡ ${PROVIDER_NAME[provider]}.`);
      await load();
    });

  const setPassword = () =>
    run(async () => {
      await api('/api/auth/forgot', { method: 'POST', json: { email: m!.email } });
      setDone(`Đã gửi thư tới ${m!.email}. Mở thư trong 30 phút và bấm liên kết để đặt mật khẩu. Đặt xong bạn cần đăng nhập lại.`);
    });

  if (!m) return error ? <LoadError error={error} /> : <p role="status">Đang tải…</p>;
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
        <h2>Cách đăng nhập</h2>
        <p className="muted">Nối Google hoặc Facebook để vào Portal mà không cần gõ mật khẩu.</p>
      </div>
      <ul className="signin-list">
        <li className="signin-list__row">
          <span className="signin-list__text">
            <strong>Email và mật khẩu</strong>
            <small>{m.hasPassword ? m.email : m.emailVerified ? 'Chưa đặt mật khẩu. Cần mật khẩu khi đổi tài khoản nhận tiền hoặc xóa cửa hàng.' : 'Chưa đặt mật khẩu. Xác minh email trước: mở thư xác minh, hoặc bấm “Gửi lại thư xác minh” ở đầu trang.'}</small>
          </span>
          {!m.hasPassword && m.emailVerified && (
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={setPassword}>
              Đặt mật khẩu
            </button>
          )}
        </li>
        {m.providers.map((p) => (
          <li className="signin-list__row" key={p.provider}>
            <ProviderIcon provider={p.provider} />
            <span className="signin-list__text">
              <strong>{PROVIDER_NAME[p.provider]}</strong>
              <small>{p.linked ? `Đã nối${p.email ? `: ${p.email}` : ''}` : 'Chưa nối'}</small>
            </span>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy}
              aria-label={`${p.linked ? 'Gỡ' : 'Nối'} ${PROVIDER_NAME[p.provider]}`}
              aria-expanded={active === p.provider}
              onClick={() => {
                setError(undefined);
                setDone(undefined);
                if (!p.linked && !m.hasPassword) void link(p.provider);
                else setActive(active === p.provider ? undefined : p.provider);
              }}
            >
              {p.linked ? 'Gỡ' : 'Nối'}
            </button>
          </li>
        ))}
      </ul>
      {row && (
        <form className="stack" onSubmit={confirm} key={row.provider}>
          <p>
            {row.linked
              ? `Gỡ ${PROVIDER_NAME[row.provider]}? Bạn sẽ không đăng nhập bằng ${PROVIDER_NAME[row.provider]} được nữa, có thể nối lại sau.`
              : `Nhập mật khẩu Mini App Portal, rồi chọn tài khoản ${PROVIDER_NAME[row.provider]} muốn nối.`}
          </p>
          {m.hasPassword && (
            <label className="field">
              <span>Mật khẩu Mini App Portal</span>
              <PasswordInput name="password" required autoComplete="current-password" autoFocus />
            </label>
          )}
          <div className="actions">
            <button className={row.linked ? 'btn btn--danger' : 'btn'} disabled={busy}>
              {busy ? 'Đang xử lý…' : `${row.linked ? 'Gỡ' : 'Nối'} ${PROVIDER_NAME[row.provider]}`}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setActive(undefined)}>
              Hủy
            </button>
          </div>
        </form>
      )}
      <ErrorBox error={error} />
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
    </section>
  );
}
