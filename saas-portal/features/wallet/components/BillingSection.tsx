'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { STATUS_TEXT, invoiceRef, normalizeTaxCode, validateBilling, vatText, type BillingErrors, type BillingProfile, type Invoice } from '../lib/billing';
import { api } from '../../../lib/client';
import { formatCredit, formatVnd } from '../lib/wallet';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { viFormat } from '../../../lib/i18n/format';

const EMPTY: BillingProfile = { buyerType: 'company', taxCode: '', legalName: '', address: '', email: '' };

/** Thông tin xuất hóa đơn và danh sách hóa đơn tiền nạp (S84). Trong trang Ví Credit, chỉ OWNER/ADMIN. */
export function BillingSection() {
  const { shop } = useShop();
  const [profile, setProfile] = useState<BillingProfile | null>();
  const [invoices, setInvoices] = useState<Invoice[]>();
  const [form, setForm] = useState<BillingProfile>(EMPTY);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<BillingErrors>({});
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<{ profile: BillingProfile | null; invoices: Invoice[] }>('/api/proxy/manage/billing', { merchantId: shop.id })
      .then((r) => {
        setProfile(r.profile);
        setInvoices(r.invoices);
        if (!r.profile) setEditing(true);
      })
      .catch(setError);
  }, [shop.id]);

  const set = (k: keyof BillingProfile) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    const errs = validateBilling(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(undefined);
    try {
      const p = await api<BillingProfile>('/api/proxy/manage/billing', {
        method: 'PUT',
        merchantId: shop.id,
        json: { ...form, taxCode: normalizeTaxCode(form.taxCode ?? '') || undefined },
      });
      setProfile(p);
      setEditing(false);
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const field = (k: keyof BillingProfile, label: string, props: Record<string, unknown> = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={(form[k] as string) ?? ''} onChange={(e) => set(k)(e.target.value)} aria-invalid={!!errors[k]} disabled={busy} {...props} />
      {errors[k] && <small className="field-error">{errors[k]}</small>}
    </label>
  );

  return (
    <section className="card stack">
      <h2>Hóa đơn</h2>
      {error ? <ErrorBox error={error} /> : null}
      {profile === undefined ? (
        <p role="status">Đang tải…</p>
      ) : editing ? (
        <form className="stack billing-form" onSubmit={save} noValidate>
          {!profile && <p className="muted">Khai thông tin để hóa đơn ghi đúng người mua. Chưa khai thì hóa đơn không ghi tên người mua.</p>}
          <fieldset className="billing-form__type" disabled={busy}>
            <legend>Xuất hóa đơn cho</legend>
            <label className="check">
              <input type="radio" name="buyerType" checked={form.buyerType === 'company'} onChange={() => set('buyerType')('company')} /> Doanh nghiệp, hộ kinh doanh
            </label>
            <label className="check">
              <input type="radio" name="buyerType" checked={form.buyerType === 'personal'} onChange={() => set('buyerType')('personal')} /> Cá nhân
            </label>
          </fieldset>
          {field('taxCode', form.buyerType === 'company' ? 'Mã số thuế' : 'Mã số thuế (nếu có)', { inputMode: 'numeric', autoComplete: 'off' })}
          {field('legalName', form.buyerType === 'company' ? 'Tên đơn vị' : 'Họ tên')}
          {field('address', 'Địa chỉ')}
          {field('email', 'Email nhận hóa đơn', { type: 'email', autoComplete: 'email' })}
          <div className="row">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu thông tin hóa đơn'}
            </button>
            {profile && (
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setEditing(false)}>
                Hủy
              </button>
            )}
          </div>
        </form>
      ) : (
        profile && (
          <div className="billing-profile">
            <dl className="topup__info">
              <dt>Người mua</dt>
              <dd>{profile.legalName}</dd>
              {profile.taxCode && (
                <>
                  <dt>Mã số thuế</dt>
                  <dd>{profile.taxCode}</dd>
                </>
              )}
              <dt>Địa chỉ</dt>
              <dd>{profile.address}</dd>
              <dt>Email nhận</dt>
              <dd>{profile.email}</dd>
            </dl>
            {saved && (
              <small className="muted" role="status">
                Đã lưu. Áp dụng cho các hóa đơn chưa xuất.
              </small>
            )}
            <div>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setForm({ ...profile, taxCode: profile.taxCode ?? '' });
                  setErrors({});
                  setSaved(false);
                  setEditing(true);
                }}
              >
                Sửa thông tin hóa đơn
              </button>
            </div>
          </div>
        )
      )}

      {invoices && invoices.length > 0 ? (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Ngày nạp</th>
                <th className="num">Số tiền</th>
                <th className="num">Credit</th>
                <th>Thuế</th>
                <th>Hóa đơn</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td>{viFormat.date(i.paidAt)}</td>
                  <td className="num">{formatVnd(i.totalVnd)}</td>
                  <td className="num">{formatCredit(i.credits)}</td>
                  <td>
                    {vatText(i.vatRate)}
                    {i.vatRate !== null && <small className="muted"> ({formatVnd(i.vatVnd)})</small>}
                  </td>
                  <td>
                    {i.status === 'ISSUED' ? (
                      <>
                        {invoiceRef(i.invoiceSeries!, i.invoiceNo!, i.issuedOn!).replace(/^s/, 'S')}
                        {i.replaces.map((r) => (
                          <small key={`${r.series}-${r.no}`} className="muted invoice-replaced">
                            Thay thế hóa đơn {invoiceRef(r.series, r.no, r.issuedOn)}
                          </small>
                        ))}
                      </>
                    ) : (
                      <span className="badge">{STATUS_TEXT[i.status]}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        invoices && <p className="muted">Chưa có hóa đơn. Mỗi lần nạp Credit sẽ có một hóa đơn ở đây.</p>
      )}
    </section>
  );
}
