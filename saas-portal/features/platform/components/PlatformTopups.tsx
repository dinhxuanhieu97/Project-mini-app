'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../../lib/client';
import { RESOLUTION_TEXT, REVIEW_TEXT, codesIn, normalizeCode, type PlatformTopup } from '../lib/platform';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { viFormat } from '../../../lib/i18n/format';

type Mode = 'assign' | 'REFUNDED' | 'IGNORED';
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;
const time = viFormat.dateTime;

/** Quản trị nền tảng: tiền vào tài khoản nền tảng mà không tự khớp được ví nào (S83). */
export function PlatformTopups() {
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const [list, setList] = useState<PlatformTopup[]>();
  const [error, setError] = useState<unknown>();
  const [openId, setOpenId] = useState<string>();
  const [flash, setFlash] = useState<string>();

  const load = () => {
    setList(undefined);
    api<PlatformTopup[]>(`/api/proxy/platform/topups?status=${status}`).then(setList).catch(setError);
  };
  useEffect(load, [status]);

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Nạp tiền cần xử lý</h1>
        <span className="muted">Tiền vào tài khoản nền tảng nhưng không tự cộng được vào ví nào</span>
      </div>
      <div className="tabs">
        {(['open', 'done'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
            {s === 'open' ? 'Cần xử lý' : 'Đã xử lý'}
          </button>
        ))}
      </div>
      {flash && (
        <StatusNotice>
          {flash}
        </StatusNotice>
      )}
      {error ? <ErrorBox error={error} /> : null}
      {!list ? (
        <p role="status">Đang tải…</p>
      ) : list.length === 0 ? (
        <p className="muted">{status === 'open' ? 'Không có giao dịch nào cần xử lý.' : 'Chưa xử lý giao dịch nào.'}</p>
      ) : (
        <ul className="ptx-list">
          {list.map((t) => (
            <li key={t.id} className="card ptx">
              <div className="ptx__head">
                <strong className="ptx__amount">{vnd(t.amount)}</strong>
                <span className="muted">{time(t.transactionAt)}</span>
                <span className="badge">{t.resolution ? RESOLUTION_TEXT[t.resolution] : REVIEW_TEXT[t.review]}</span>
              </div>
              <div>
                Nội dung: <code>{t.content || '(trống)'}</code>
              </div>
              <small className="muted">
                Tài khoản nhận {t.accountNumber}
                {t.referenceCode ? ` · Mã tham chiếu ${t.referenceCode}` : ''}
              </small>
              {t.resolution ? (
                <small>
                  {t.merchantName ? `Cộng cho ${t.merchantName} · ` : ''}
                  {t.resolvedBy} lúc {time(t.resolvedAt!)} · Ghi chú: {t.note}
                </small>
              ) : openId === t.id ? (
                <ResolveForm
                  tx={t}
                  onCancel={() => setOpenId(undefined)}
                  onDone={(msg) => {
                    setFlash(msg);
                    setOpenId(undefined);
                    load();
                  }}
                />
              ) : (
                <div>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      setFlash(undefined);
                      setOpenId(t.id);
                    }}
                  >
                    Xử lý
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ResolveForm({ tx, onCancel, onDone }: { tx: PlatformTopup; onCancel: () => void; onDone: (msg: string) => void }) {
  const suggestions = codesIn(tx.content);
  const [mode, setMode] = useState<Mode>('assign');
  const [code, setCode] = useState(suggestions.length === 1 ? suggestions[0]! : '');
  const [shop, setShop] = useState<{ code: string; name: string } | null>(null);
  const [lookupError, setLookupError] = useState<string>();
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const normalized = normalizeCode(code);

  useEffect(() => {
    setShop(null);
    setLookupError(undefined);
    if (mode !== 'assign' || !normalized) return;
    const t = setTimeout(() => {
      api<{ topupCode: string; merchantName: string }>(`/api/proxy/platform/wallets/${normalized}`)
        .then((w) => setShop({ code: w.topupCode, name: w.merchantName }))
        .catch(() => setLookupError('Không có cửa hàng nào dùng mã nạp này.'));
    }, 300);
    return () => clearTimeout(t);
  }, [normalized, mode]);

  const ready = note.trim() !== '' && password !== '' && (mode !== 'assign' || !!shop);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'assign') {
        const r = await api<{ merchantName: string; balance: number }>(`/api/proxy/platform/topups/${tx.id}/assign`, { method: 'POST', json: { code: shop!.code, note, password } });
        onDone(`Đã cộng ${vnd(tx.amount)} cho ${r.merchantName}. Số dư mới: ${r.balance.toLocaleString('vi-VN')} Credit.`);
      } else {
        await api(`/api/proxy/platform/topups/${tx.id}/close`, { method: 'POST', json: { resolution: mode, note, password } });
        onDone(`Đã đánh dấu giao dịch ${vnd(tx.amount)}: ${RESOLUTION_TEXT[mode].toLowerCase()}.`);
      }
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="stack ptx__form" onSubmit={submit}>
      <fieldset className="ptx__modes" disabled={busy}>
        <legend>Cách xử lý</legend>
        {(
          [
            ['assign', 'Cộng vào ví của shop'],
            ['REFUNDED', 'Đã hoàn tiền cho người chuyển'],
            ['IGNORED', 'Bỏ qua (không phải tiền nạp ví)'],
          ] as const
        ).map(([v, label]) => (
          <label key={v} className="check">
            <input type="radio" name={`mode-${tx.id}`} checked={mode === v} onChange={() => setMode(v)} /> {label}
          </label>
        ))}
      </fieldset>
      {mode === 'assign' && (
        <label className="field">
          <span>Mã nạp của shop</span>
          <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ví dụ: NAP1A2B3C4D5E" autoComplete="off" disabled={busy} />
          {suggestions.length > 1 && <small className="muted">Nội dung có {suggestions.length} mã: {suggestions.join(', ')}. Hỏi shop để chọn đúng.</small>}
          {shop && <small className="ptx__shop">Cửa hàng: {shop.name}</small>}
          {lookupError && <small className="field-error">{lookupError}</small>}
        </label>
      )}
      <label className="field">
        <span>Ghi chú</span>
        <input required value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={mode === 'assign' ? 'Ví dụ: shop gửi ảnh chụp chuyển khoản' : 'Ví dụ: đã chuyển trả ngày …'} disabled={busy} />
      </label>
      <label className="field">
        <span>Mật khẩu của bạn</span>
        <PasswordInput required placeholder="Nhập mật khẩu đăng nhập" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
      </label>
      {error ? <ErrorBox error={error} /> : null}
      <div className="row">
        <button type="submit" className="btn" disabled={!ready || busy}>
          {busy ? 'Đang xử lý…' : mode === 'assign' ? `Cộng ${vnd(tx.amount)}${shop ? ` cho ${shop.name}` : ''}` : 'Xác nhận'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Hủy
        </button>
      </div>
    </form>
  );
}
