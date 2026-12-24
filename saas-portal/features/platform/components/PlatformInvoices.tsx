'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { todayVn, type PlatformInvoice, type RevisionAction } from '../../wallet/lib/billing';
import { REVISION_TEXT, invoiceRef, vatText } from '../lib/platform';
import { api } from '../../../lib/client';
import { formatCredit } from '../../wallet/lib/wallet';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { viFormat } from '../../../lib/i18n/format';

const SERIES_KEY = 'platform.invoiceSeries';
const { date, vnd: formatVnd } = viFormat;

/** Quản trị nền tảng: hóa đơn tiền nạp chờ xuất (S84). Xuất trên phần mềm hóa đơn điện tử rồi ghi số vào đây. */
export function PlatformInvoices() {
  const [status, setStatus] = useState<'pending' | 'issued'>('pending');
  const [list, setList] = useState<PlatformInvoice[]>();
  const [error, setError] = useState<unknown>();
  const [openId, setOpenId] = useState<string>();
  const overdue = list?.filter((i) => i.overdue).length ?? 0;
  const [flash, setFlash] = useState<string>();

  const load = () => {
    setList(undefined);
    api<PlatformInvoice[]>(`/api/proxy/platform/invoices?status=${status}`).then(setList).catch(setError);
  };
  useEffect(load, [status]);

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Hóa đơn tiền nạp</h1>
        <span className="muted">Mỗi lần shop nạp Credit cần một hóa đơn điện tử. Xuất trên phần mềm hóa đơn rồi ghi số vào đây.</span>
      </div>
      <div className="tabs">
        {(['pending', 'issued'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
            {s === 'pending' ? 'Chờ xuất' : 'Đã xuất'}
          </button>
        ))}
      </div>
      {flash && (
        <StatusNotice>
          {flash}
        </StatusNotice>
      )}
      {error ? <ErrorBox error={error} /> : null}
      {status === 'pending' && overdue > 0 && (
        <div className="alert alert--error" role="status">
          {overdue} hóa đơn đã chờ quá 1 ngày. Hóa đơn cần lập tại thời điểm nhận tiền; xuất ngay để tránh bị phạt.
        </div>
      )}
      {!list ? (
        <p role="status">Đang tải…</p>
      ) : list.length === 0 ? (
        <p className="muted">{status === 'pending' ? 'Không có hóa đơn nào chờ xuất.' : 'Chưa ghi số hóa đơn nào.'}</p>
      ) : (
        <ul className="ptx-list">
          {list.map((i) => (
            <li key={i.id} className="card ptx">
              <div className="ptx__head">
                <strong className="ptx__amount">{formatVnd(i.totalVnd)}</strong>
                <span>{i.merchantName}</span>
                <span className="muted">Nhận tiền {date(i.paidAt)}</span>
                {i.overdue && <span className="badge badge--overdue">Quá 1 ngày</span>}
              </div>
              <dl className="topup__info">
                <dt>Hàng hóa, dịch vụ</dt>
                <dd>{formatCredit(i.credits, viFormat)} Mini App Portal</dd>
                <dt>Tiền trước thuế</dt>
                <dd>{formatVnd(i.pretaxVnd)}</dd>
                <dt>Thuế</dt>
                <dd>
                  {vatText(i.vatRate)}
                  {i.vatRate !== null && `: ${formatVnd(i.vatVnd)}`}
                </dd>
                <dt>Người mua</dt>
                <dd>
                  {i.buyer ? (
                    <>
                      {i.buyer.legalName}
                      {i.buyer.taxCode && ` · MST ${i.buyer.taxCode}`}
                      <br />
                      {i.buyer.address}
                      <br />
                      {i.buyer.email}
                    </>
                  ) : (
                    <span className="muted">Shop chưa khai thông tin; hóa đơn không ghi tên người mua.</span>
                  )}
                </dd>
              </dl>
              {i.status === 'ISSUED' ? (
                <>
                  <small>
                    Hóa đơn {invoiceRef(i.invoiceSeries!, i.invoiceNo!, i.issuedOn!)} · {i.issuedBy}
                  </small>
                  {i.history.length > 0 && (
                    <ul className="invoice-history">
                      {i.history.map((h) => (
                        <li key={h.at}>
                          <small className="muted">
                            {REVISION_TEXT[h.action]}: {invoiceRef(h.series, h.no, h.issuedOn)}. Lý do: {h.reason} · {h.by}, {viFormat.dateTime(h.at)}
                          </small>
                        </li>
                      ))}
                    </ul>
                  )}
                  {openId === i.id ? (
                    <ReviseForm
                      inv={i}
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
                          setOpenId(i.id);
                        }}
                      >
                        Thay thế hoặc sửa số
                      </button>
                    </div>
                  )}
                </>
              ) : openId === i.id ? (
                <IssueForm
                  inv={i}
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
                      setOpenId(i.id);
                    }}
                  >
                    Ghi số hóa đơn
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

function IssueForm({ inv, onCancel, onDone }: { inv: PlatformInvoice; onCancel: () => void; onDone: (msg: string) => void }) {
  const [series, setSeries] = useState(() => (typeof window === 'undefined' ? '' : (localStorage.getItem(SERIES_KEY) ?? '')));
  const [no, setNo] = useState('');
  const [issuedOn, setIssuedOn] = useState(todayVn());
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const ready = series.trim() !== '' && /^[0-9]{1,8}$/.test(no.trim()) && issuedOn !== '' && password !== '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/proxy/platform/invoices/${inv.id}/issue`, { method: 'POST', json: { series, no, issuedOn, password } });
      localStorage.setItem(SERIES_KEY, series.trim().toUpperCase());
      onDone(`Đã ghi hóa đơn số ${no.trim()} cho ${inv.merchantName}.`);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="stack ptx__form" onSubmit={submit}>
      <label className="field">
        <span>Ký hiệu hóa đơn</span>
        <input required value={series} onChange={(e) => setSeries(e.target.value)} placeholder="Ví dụ: 1C26TAA" maxLength={20} autoComplete="off" disabled={busy} />
      </label>
      <label className="field">
        <span>Số hóa đơn</span>
        <input required placeholder="Ví dụ: 00000012" value={no} onChange={(e) => setNo(e.target.value)} inputMode="numeric" maxLength={8} autoComplete="off" disabled={busy} />
        {no.trim() !== '' && !/^[0-9]{1,8}$/.test(no.trim()) && <small className="field-error">Số hóa đơn gồm tối đa 8 chữ số.</small>}
      </label>
      <label className="field">
        <span>Ngày xuất</span>
        <input required type="date" value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} disabled={busy} />
      </label>
      <label className="field">
        <span>Mật khẩu của bạn</span>
        <PasswordInput required placeholder="Nhập mật khẩu đăng nhập" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
      </label>
      {error ? <ErrorBox error={error} /> : null}
      <div className="row">
        <button type="submit" className="btn" disabled={!ready || busy}>
          {busy ? 'Đang lưu…' : 'Lưu số hóa đơn'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Hủy
        </button>
      </div>
    </form>
  );
}

function ReviseForm({ inv, onCancel, onDone }: { inv: PlatformInvoice; onCancel: () => void; onDone: (msg: string) => void }) {
  const [action, setAction] = useState<RevisionAction>('REPLACED');
  const [series, setSeries] = useState(inv.invoiceSeries ?? '');
  const [no, setNo] = useState('');
  const [issuedOn, setIssuedOn] = useState(todayVn());
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const ready = series.trim() !== '' && /^[0-9]{1,8}$/.test(no.trim()) && issuedOn !== '' && reason.trim() !== '' && password !== '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/proxy/platform/invoices/${inv.id}/revise`, { method: 'POST', json: { action, series, no, issuedOn, reason, password } });
      onDone(action === 'REPLACED' ? `Đã ghi hóa đơn thay thế số ${no.trim()} cho ${inv.merchantName}.` : `Đã sửa số hóa đơn thành ${no.trim()}.`);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="stack ptx__form" onSubmit={submit}>
      <fieldset className="ptx__modes" disabled={busy}>
        <legend>Việc cần ghi</legend>
        <label className="check">
          <input type="radio" name={`rev-${inv.id}`} checked={action === 'REPLACED'} onChange={() => setAction('REPLACED')} /> Đã xuất hóa đơn thay thế trên phần mềm hóa đơn
        </label>
        <label className="check">
          <input
            type="radio"
            name={`rev-${inv.id}`}
            checked={action === 'CORRECTED'}
            onChange={() => {
              setAction('CORRECTED');
              setIssuedOn(inv.issuedOn ?? todayVn());
            }}
          />{' '}
          Chỉ gõ nhầm số khi ghi vào đây
        </label>
      </fieldset>
      <small className="muted">
        {action === 'REPLACED'
          ? 'Hóa đơn điện tử đã gửi cơ quan thuế không xóa được. Sai thông tin thì xuất hóa đơn thay thế trên phần mềm hóa đơn rồi ghi số mới ở đây; thông tin người mua được lấy lại theo bản shop đang khai.'
          : 'Số cũ vẫn được giữ trong nhật ký; thông tin người mua không đổi.'}
      </small>
      <label className="field">
        <span>Ký hiệu {action === 'REPLACED' ? 'hóa đơn thay thế' : 'đúng'}</span>
        <input required value={series} onChange={(e) => setSeries(e.target.value)} placeholder="Ví dụ: 1C26TAA" maxLength={20} autoComplete="off" disabled={busy} />
      </label>
      <label className="field">
        <span>Số {action === 'REPLACED' ? 'hóa đơn thay thế' : 'đúng'}</span>
        <input required placeholder="Ví dụ: 00000012" value={no} onChange={(e) => setNo(e.target.value)} inputMode="numeric" maxLength={8} autoComplete="off" disabled={busy} />
        {no.trim() !== '' && !/^[0-9]{1,8}$/.test(no.trim()) && <small className="field-error">Số hóa đơn gồm tối đa 8 chữ số.</small>}
      </label>
      <label className="field">
        <span>Ngày xuất</span>
        <input required type="date" value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} disabled={busy} />
      </label>
      <label className="field">
        <span>Lý do</span>
        <input required value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder={action === 'REPLACED' ? 'Ví dụ: sai mã số thuế người mua' : 'Ví dụ: gõ nhầm 12 thành 21'} disabled={busy} />
      </label>
      <label className="field">
        <span>Mật khẩu của bạn</span>
        <PasswordInput required placeholder="Nhập mật khẩu đăng nhập" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" disabled={busy} />
      </label>
      {error ? <ErrorBox error={error} /> : null}
      <div className="row">
        <button type="submit" className="btn" disabled={!ready || busy}>
          {busy ? 'Đang lưu…' : action === 'REPLACED' ? 'Lưu hóa đơn thay thế' : 'Lưu số đúng'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Hủy
        </button>
      </div>
    </form>
  );
}
