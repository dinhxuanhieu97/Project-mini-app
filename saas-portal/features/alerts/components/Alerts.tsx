'use client';
import type { AlertSettings } from '@saas/schema';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { SMTP_PRESETS, parseRecipients, presetFor, type SmtpPresetId } from '../lib/alerts';
import { api } from '../../../lib/client';
import { BROWSER_NOTIFY_KEY } from './NewOrders';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';

const BASE = '/api/proxy/manage/alerts';

export function Alerts() {
  const { shop } = useShop();
  return (
    <div className="stack">
      <div className="head">
        <h1>Thông báo</h1>
      </div>
      <Browser />
      {shop.role === 'STAFF' ? (
        <div className="card muted">Chủ cửa hàng hoặc quản trị viên cài thông báo qua email.</div>
      ) : (
        <Email merchantId={shop.id} isOwner={shop.role === 'OWNER'} />
      )}
    </div>
  );
}

function Browser() {
  const [state, setState] = useState<'unsupported' | 'blocked' | 'on' | 'off'>('off');
  const read = useCallback(() => {
    if (typeof Notification === 'undefined') return setState('unsupported');
    if (Notification.permission === 'denied') return setState('blocked');
    setState(Notification.permission === 'granted' && localStorage.getItem(BROWSER_NOTIFY_KEY) === '1' ? 'on' : 'off');
  }, []);
  useEffect(read, [read]);

  async function toggle() {
    if (state === 'on') localStorage.removeItem(BROWSER_NOTIFY_KEY);
    else if ((await Notification.requestPermission()) === 'granted') localStorage.setItem(BROWSER_NOTIFY_KEY, '1');
    read();
  }

  return (
    <section className="card stack">
      <h2>Trên Portal đang mở</h2>
      <p className="muted">Đơn mới và lịch hẹn mới hiện ở đầu trang, kèm số đang chờ cạnh mục Đơn hàng, Lịch hẹn và trên tên thẻ trình duyệt. Portal kiểm tra 20 giây một lần.</p>
      {state === 'unsupported' ? (
        <p>Trình duyệt này không hỗ trợ thông báo.</p>
      ) : state === 'blocked' ? (
        <p>Trình duyệt đang chặn thông báo từ trang này. Mở cài đặt trang của trình duyệt để cho phép.</p>
      ) : (
        <div className="actions">
          <button type="button" className={state === 'on' ? 'btn btn--ghost' : 'btn'} onClick={() => void toggle()}>
            {state === 'on' ? 'Tắt thông báo trình duyệt' : 'Bật thông báo trình duyệt'}
          </button>
          {state === 'on' && <span className="muted">Đang bật trên máy này.</span>}
        </div>
      )}
    </section>
  );
}

function Email({ merchantId, isOwner }: { merchantId: string; isOwner: boolean }) {
  const [data, setData] = useState<{ settings: AlertSettings | null }>();
  const [preset, setPreset] = useState<SmtpPresetId>('gmail');
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const unsaved = useFormUnsaved();

  const load = useCallback(() => {
    api<{ settings: AlertSettings | null }>(BASE, { merchantId }).then((d) => {
      setData(d);
      if (d.settings) setPreset(presetFor(d.settings.smtpHost));
    }, setError);
  }, [merchantId]);
  useEffect(load, [load]);

  if (!data) return error ? <LoadError error={error} /> : <p>Đang tải cài đặt email…</p>;
  const s = data.settings;
  const chosen = SMTP_PRESETS.find((p) => p.id === preset);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      setNotice(await action());
    } catch (e) {
      setError(e);
    } finally {
      load();
      setBusy(false);
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const value = (name: string) => String(f.get(name) ?? '');
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await api<{ settings: AlertSettings }>(BASE, {
        method: 'PUT',
        merchantId,
        json: {
          enabled: f.has('enabled'),
          smtpHost: chosen?.host ?? value('smtpHost'),
          smtpPort: chosen?.port ?? Number(value('smtpPort')),
          smtpUser: value('smtpUser'),
          ...(value('smtpPassword') ? { smtpPassword: value('smtpPassword') } : {}),
          ...(value('fromName').trim() ? { fromName: value('fromName') } : {}),
          recipients: parseRecipients(value('recipients')),
          onNewOrder: f.has('onNewOrder'),
          onPaid: f.has('onPaid'),
          onBooking: f.has('onBooking'),
          password: value('password'),
        },
      });
      setData(r);
      unsaved.clear();
      (form.elements.namedItem('smtpPassword') as HTMLInputElement).value = '';
      setNotice('Đã lưu. Bấm “Gửi thư thử” để kiểm tra.');
    } catch (err) {
      setError(err);
    } finally {
      // Không giữ mật khẩu trên màn hình.
      const password = form.elements.namedItem('password') as HTMLInputElement | null;
      if (password) password.value = '';
      setBusy(false);
    }
  }

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span>{label}</span>
      {props.type === 'password' ? <PasswordInput name={name} disabled={!isOwner || busy} {...props} /> : <input name={name} disabled={!isOwner || busy} {...props} />}
    </label>
  );
  const check = (name: string, label: string, on: boolean) => (
    <label className="check">
      <input type="checkbox" name={name} defaultChecked={on} disabled={!isOwner || busy} /> {label}
    </label>
  );

  return (
    <section className="card stack">
      <h2>Qua email, cả khi không mở Portal</h2>
      <p className="muted">
        Thư gửi bằng tài khoản email của cửa hàng. Thư có tên khách, số điện thoại đã che bớt, món hoặc dịch vụ; không có địa chỉ.
        {!isOwner && ' Chỉ chủ cửa hàng được thay đổi.'}
      </p>
      <form key={s ? JSON.stringify([s.smtpHost, s.smtpUser, s.recipients]) : 'new'} className="stack" onSubmit={save} onChange={unsaved.onChange}>
        {check('enabled', 'Bật gửi email', s?.enabled ?? true)}
        <label className="field">
          <span>Dịch vụ email</span>
          <select value={preset} disabled={!isOwner || busy} onChange={(e) => setPreset(e.target.value as SmtpPresetId)}>
            {SMTP_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">Máy chủ khác</option>
          </select>
        </label>
        {preset === 'custom' && (
          <>
            {input('smtpHost', 'Máy chủ gửi mail (SMTP)', { defaultValue: s?.smtpHost, required: true, placeholder: 'smtp.tenmien.vn' })}
            <label className="field">
              <span>Cổng</span>
              <select name="smtpPort" defaultValue={String(s?.smtpPort ?? 465)} disabled={!isOwner || busy}>
                <option value="465">465 (SSL)</option>
                <option value="587">587 (STARTTLS)</option>
              </select>
            </label>
          </>
        )}
        {input('smtpUser', 'Email gửi', { type: 'email', defaultValue: s?.smtpUser, required: true })}
        {input('smtpPassword', preset === 'gmail' ? 'Mật khẩu ứng dụng Gmail' : 'Mật khẩu email gửi', {
          type: 'password',
          autoComplete: 'new-password',
          required: !s,
          placeholder: s ? 'Đã lưu, để trống nếu không đổi' : undefined,
          maxLength: 200,
        })}
        {input('fromName', 'Tên người gửi (không bắt buộc)', { defaultValue: s?.fromName, maxLength: 80 })}
        <label className="field">
          <span>Email nhận (mỗi dòng một địa chỉ, tối đa 5)</span>
          <textarea name="recipients" rows={3} required disabled={!isOwner || busy} defaultValue={s?.recipients.join('\n')} />
        </label>
        {check('onNewOrder', 'Báo khi có đơn mới', s?.onNewOrder ?? true)}
        {check('onPaid', 'Báo khi đơn nhận đủ tiền chuyển khoản', s?.onPaid ?? true)}
        {check('onBooking', 'Báo lịch hẹn mới và nhắc trước giờ hẹn', s?.onBooking ?? true)}
        {isOwner && input('password', 'Mật khẩu đăng nhập (xác nhận thay đổi)', { type: 'password', autoComplete: 'current-password', required: true, maxLength: 128 })}
        <ErrorBox error={error} />
        {notice && <div className="alert">{notice}</div>}
        {s?.lastError && <div className="alert alert--error">Lần gửi gần nhất bị lỗi: {s.lastError}</div>}
        {s?.lastSentAt && !s.lastError && <p className="muted">Gửi thành công gần nhất: {new Date(s.lastSentAt).toLocaleString('vi-VN')}</p>}
        {isOwner && (
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              Lưu cài đặt email
            </button>
            {s && (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={() => void run(async () => `Đã gửi thư thử tới ${(await api<{ sentTo: string[] }>(`${BASE}/test`, { method: 'POST', merchantId })).sentTo.join(', ')}.`)}
              >
                Gửi thư thử
              </button>
            )}
          </div>
        )}
      </form>
    </section>
  );
}
