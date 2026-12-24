'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { normalizeTaxCode, validateBilling, vatText, type BillingErrors, type BillingProfile, type Invoice } from '../lib/billing';
import { api } from '../../../lib/client';
import { formatCredit } from '../lib/wallet';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

const EMPTY: BillingProfile = { buyerType: 'company', taxCode: '', legalName: '', address: '', email: '' };

/** Thông tin xuất hóa đơn và danh sách hóa đơn tiền nạp (S84). Trong trang Ví Credit, chỉ OWNER/ADMIN. */
export function BillingSection() {
  const { shop } = useShop();
  const t = useTranslations('wallet');
  const common = useTranslations('common');
  const ex = useTranslations('common.example');
  const format = useFormat();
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
    const errs = validateBilling(form, t);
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
      <h2>{t('billing.title')}</h2>
      {error ? <ErrorBox error={error} /> : null}
      {profile === undefined ? (
        <Loading shape="fields" count={4} />
      ) : editing ? (
        <form className="stack billing-form" onSubmit={save} noValidate>
          {!profile && <p className="muted">{t('billing.intro')}</p>}
          <fieldset className="billing-form__type" disabled={busy}>
            <legend>{t('billing.for')}</legend>
            <label className="check">
              <input type="radio" name="buyerType" checked={form.buyerType === 'company'} onChange={() => set('buyerType')('company')} /> {t('billing.company')}
            </label>
            <label className="check">
              <input type="radio" name="buyerType" checked={form.buyerType === 'personal'} onChange={() => set('buyerType')('personal')} /> {t('billing.personal')}
            </label>
          </fieldset>
          {field('taxCode', t(form.buyerType === 'company' ? 'billing.taxCode' : 'billing.taxCodeOptional'), { inputMode: 'numeric', autoComplete: 'off', 'aria-required': form.buyerType === 'company', placeholder: ex('number', { n: '0312345678' }) })}
          {field('legalName', t(form.buyerType === 'company' ? 'billing.companyName' : 'billing.personName'), { 'aria-required': true, placeholder: form.buyerType === 'company' ? t('billing.companyExample') : ex('personName') })}
          {field('address', t('billing.address'), { 'aria-required': true, placeholder: t('billing.addressExample') })}
          {field('email', t('billing.email'), { type: 'email', autoComplete: 'email', 'aria-required': true, placeholder: ex('email') })}
          <div className="row">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? common('saving') : t('billing.save')}
            </button>
            {profile && (
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setEditing(false)}>
                {common('cancel')}
              </button>
            )}
          </div>
        </form>
      ) : (
        profile && (
          <div className="billing-profile">
            <dl className="topup__info">
              <dt>{t('billing.buyer')}</dt>
              <dd>{profile.legalName}</dd>
              {profile.taxCode && (
                <>
                  <dt>{t('billing.taxCode')}</dt>
                  <dd>{profile.taxCode}</dd>
                </>
              )}
              <dt>{t('billing.address')}</dt>
              <dd>{profile.address}</dd>
              <dt>{t('billing.emailShort')}</dt>
              <dd>{profile.email}</dd>
            </dl>
            {saved && (
              <small className="muted" role="status">
                {t('billing.saved')}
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
                {t('billing.edit')}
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
                <th>{t('billing.date')}</th>
                <th className="num">{t('billing.amount')}</th>
                <th className="num">{t('billing.credit')}</th>
                <th>{t('billing.tax')}</th>
                <th>{t('billing.invoice')}</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td>{format.date(i.paidAt)}</td>
                  <td className="num">{format.vnd(i.totalVnd)}</td>
                  <td className="num">{formatCredit(i.credits, format)}</td>
                  <td>
                    {vatText(i.vatRate, t, format)}
                    {i.vatRate !== null && <small className="muted"> ({format.vnd(i.vatVnd)})</small>}
                  </td>
                  <td>
                    {i.status === 'ISSUED' ? (
                      <>
                        {t('billing.ref', { no: i.invoiceNo!, series: i.invoiceSeries!, date: format.day(i.issuedOn!) })}
                        {i.replaces.map((r) => (
                          <small key={`${r.series}-${r.no}`} className="muted invoice-replaced">
                            {t('billing.replaces', { no: r.no, series: r.series, date: format.day(r.issuedOn) })}
                          </small>
                        ))}
                      </>
                    ) : (
                      <span className="badge">{t('billing.pending')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        invoices && <p className="muted">{t('billing.empty')}</p>
      )}
    </section>
  );
}
