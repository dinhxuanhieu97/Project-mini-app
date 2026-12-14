'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { api } from '../../../lib/client';
import { qrModel } from '../../../lib/qr';

interface Me {
  user: { email: string; emailVerified?: boolean; twoFactorEnabled?: boolean };
  merchants: { role: string }[];
}

/** Xác thực 2 lớp ở trang Cài đặt (BR-070): công tắc bật/tắt, tùy người dùng; mã dự phòng, tạo lại mã. */
export function TwoFactorSettings() {
  const [me, setMe] = useState<Me>();
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string }>();
  const [codes, setCodes] = useState<string[]>();
  const [mode, setMode] = useState<'idle' | 'disable' | 'regenerate'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const load = () => api<Me>('/api/proxy/auth/me').then(setMe).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function call<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(undefined);
    try {
      return await fn();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    const r = await call(() => api<{ secret: string; otpauthUri: string }>('/api/proxy/auth/2fa/setup', { method: 'POST' }));
    if (r) setSetup(r);
  }

  async function enable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code') ?? '');
    const r = await call(() => api<{ recoveryCodes: string[] }>('/api/proxy/auth/2fa/enable', { method: 'POST', json: { code } }));
    if (!r) return;
    setSetup(undefined);
    setCodes(r.recoveryCodes);
    await load();
  }

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const json = Object.fromEntries(new FormData(e.currentTarget));
    const path = mode === 'disable' ? 'disable' : 'recovery-codes';
    const r = await call(() => api<{ recoveryCodes?: string[] }>(`/api/proxy/auth/2fa/${path}`, { method: 'POST', json }));
    if (!r) return;
    setMode('idle');
    setCodes(r.recoveryCodes);
    await load();
  }

  if (!me) return error ? <LoadError error={error} /> : <p role="status">Đang tải…</p>;
  const on = !!me.user.twoFactorEnabled;
  // Chưa xác minh email thì chưa bật được (S211); dải nhắc ở đầu trang có nút gửi lại thư.
  const needsEmail = !on && me.user.emailVerified === false;
  // Công tắc hiện trạng thái người dùng muốn: đang làm bước bật thì sáng, đang xác nhận tắt thì tối.
  const checked = on ? mode !== 'disable' : !!setup;

  function toggle() {
    setError(undefined);
    if (on) setMode(mode === 'disable' ? 'idle' : 'disable');
    else if (setup) setSetup(undefined);
    else void start();
  }

  return (
    <section className="card stack">
      <div className="switch-row">
        <div className="switch-row__text">
          <h2 id="tfa-title">Xác thực 2 lớp khi đăng nhập</h2>
          <p className="muted" id="tfa-desc">
            Bật thì mỗi lần đăng nhập cần thêm mã 6 số từ ứng dụng xác thực trên điện thoại (Google Authenticator, Microsoft Authenticator…). Không muốn nhập mã mỗi lần thì tắt.
          </p>
          {needsEmail && (
            <p id="tfa-need-email">
              <strong>Xác minh email trước để bật.</strong> Mở thư xác minh, hoặc bấm “Gửi lại thư xác minh” ở đầu trang.
            </p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={checked}
          aria-labelledby="tfa-title"
          aria-describedby={needsEmail ? 'tfa-desc tfa-need-email' : 'tfa-desc'}
          onClick={toggle}
          disabled={busy || needsEmail}
        />
      </div>

      {codes && (
        <div className="alert alert--warn" role="status">
          <strong>Lưu {codes.length} mã dự phòng này ở nơi an toàn.</strong> Mất điện thoại thì nhập một mã thay cho mã 6 số; mỗi mã dùng một lần. Mã chỉ hiện lần này.
          <pre className="recovery-codes">{codes.join('\n')}</pre>
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}>
              Sao chép
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setCodes(undefined)}>
              Tôi đã lưu
            </button>
          </div>
        </div>
      )}

      <ErrorBox error={error} />

      {!on && setup && (
        <form className="stack" onSubmit={enable}>
          <ol className="steps">
            <li>Mở ứng dụng xác thực, chọn thêm tài khoản và quét mã QR.</li>
            <li>Nhập mã 6 số ứng dụng hiện ra.</li>
          </ol>
          <Qr text={setup.otpauthUri} />
          <small className="muted">
            Không quét được? Nhập tay khóa: <code>{setup.secret}</code>
          </small>
          <label className="field">
            <span>Mã 6 số</span>
            <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus />
          </label>
          <div className="actions">
            <button className="btn" disabled={busy}>
              {busy ? 'Đang kiểm…' : 'Xác nhận và bật'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setSetup(undefined)}>
              Hủy
            </button>
          </div>
        </form>
      )}

      {on && mode === 'idle' && (
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={() => setMode('regenerate')}>
            Tạo mã dự phòng mới
          </button>
        </div>
      )}

      {on && mode !== 'idle' && (
        <form className="stack" onSubmit={confirm}>
          {mode === 'disable' && <p className="muted">Nhập mật khẩu và mã để tắt. Tắt xong, đăng nhập chỉ cần mật khẩu.</p>}
          <label className="field">
            <span>Mật khẩu</span>
            <PasswordInput name="password" required autoComplete="current-password" />
          </label>
          <label className="field">
            <span>Mã 6 số hoặc mã dự phòng</span>
            <input name="code" autoComplete="one-time-code" maxLength={9} required />
          </label>
          <div className="actions">
            <button className={mode === 'disable' ? 'btn btn--danger' : 'btn'} disabled={busy}>
              {mode === 'disable' ? 'Tắt xác thực 2 lớp' : 'Tạo mã mới'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setMode('idle')}>
              Hủy
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Qr({ text }: { text: string }) {
  const { size, path } = qrModel(text);
  return (
    <svg className="totp-qr" viewBox={`-2 -2 ${size + 4} ${size + 4}`} role="img" aria-label="Mã QR thiết lập xác thực 2 lớp">
      <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
