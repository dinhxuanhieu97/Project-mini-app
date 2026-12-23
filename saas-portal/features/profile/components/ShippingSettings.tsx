'use client';
import type { ManageShipping } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { useShop } from '../../../components/layout/Shell';
import { SaveStatus } from '../../../components/ui/SaveStatus';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import { useUnsaved } from '../../../lib/useUnsaved';
import { readShippingForm, shippingExample, shippingToForm, tidyMoney, type ShippingErrors, type ShippingForm } from '../lib/shipping';
import { Loading } from '../../../components/ui/Loading';

const URL = '/api/proxy/manage/shipping';

/** Thẻ Giao hàng ở trang Thông tin cửa hàng: khách nhận hàng bằng cách nào, phí bao nhiêu (S193). */
export function ShippingSettings() {
  const { shop, canEdit } = useShop();
  const t = useTranslations('profile');
  const common = useTranslations('common');
  const format = useFormat();
  const [form, setForm] = useState<ShippingForm>();
  const [branches, setBranches] = useState(0);
  const [errors, setErrors] = useState<ShippingErrors>({});
  const [loadError, setLoadError] = useState<unknown>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useUnsaved(dirty);

  const show = useCallback((s: ManageShipping) => {
    setForm(shippingToForm(s, format));
    setBranches(s.visibleBranches);
  }, [format]);
  const load = useCallback(() => {
    setLoadError(undefined);
    api<ManageShipping>(URL, { merchantId: shop.id }).then(show, setLoadError);
  }, [shop.id, show]);
  useEffect(load, [load]);

  function change(patch: Partial<ShippingForm>) {
    setForm((f) => f && { ...f, ...patch });
    setErrors({});
    setError(undefined);
    setSaved(false);
    setDirty(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form || busy) return;
    const { input, errors: found } = readShippingForm(form, t, format);
    setErrors(found);
    setError(undefined);
    setSaved(false);
    if (Object.keys(found).length) {
      document.getElementById(found.methods ? 'ship-delivery' : found.fee ? 'ship-fee' : 'ship-freeFrom')?.focus();
      return;
    }
    setBusy(true);
    try {
      show(await api<ManageShipping>(URL, { method: 'PUT', merchantId: shop.id, json: input }));
      setSaved(true);
      setDirty(false);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const money = (name: 'fee' | 'freeFrom', label: string, hint: string, placeholder: string) => (
    <div className="field">
      <label htmlFor={`ship-${name}`}>{label}</label>
      <input
        id={`ship-${name}`}
        inputMode="numeric"
        autoComplete="off"
        maxLength={16}
        placeholder={placeholder}
        value={form![name]}
        aria-invalid={!!errors[name]}
        aria-describedby={`ship-${name}-hint`}
        onChange={(e) => change({ [name]: e.target.value })}
        onBlur={() => setForm((f) => f && { ...f, [name]: tidyMoney(f[name], format) })}
      />
      <small id={`ship-${name}-hint`} className={errors[name] ? 'field-error' : 'shipping__hint'}>
        {errors[name] ?? hint}
      </small>
    </div>
  );

  const example = form && shippingExample(form, t, format);
  return (
    <section className="card shipping" aria-labelledby="shipping-title">
      <h2 id="shipping-title">{t('shipping.title')}</h2>
      <p className="muted">{t('shipping.help')}</p>
      {!form ? (
        loadError ? (
          <LoadError error={loadError} onRetry={load} />
        ) : (
          <Loading shape="fields" count={4} />
        )
      ) : (
        <form onSubmit={save} noValidate>
          <fieldset className="form-cols" disabled={busy || !canEdit}>
            <div className="form-cols__full" role="group" aria-label={t('shipping.methods')}>
              {(['delivery', 'pickup'] as const).map((m) => (
                <label key={m} className="check shipping__check">
                  <input
                    id={`ship-${m}`}
                    type="checkbox"
                    checked={form[m]}
                    aria-invalid={!!errors.methods}
                    aria-describedby={errors.methods ? 'ship-methods-error' : undefined}
                    onChange={(e) => change({ [m]: e.target.checked })}
                  />
                  {t(`shipping.${m}`)}
                </label>
              ))}
              {errors.methods && (
                <p id="ship-methods-error" className="field-error" role="alert">
                  {errors.methods}
                </p>
              )}
              {form.pickup && branches === 0 && (
                <div className="alert alert--warn">
                  {t.rich('shipping.noBranch', { branch: (c) => <Link href="/content/branch">{c}</Link> })}
                </div>
              )}
            </div>
            {form.delivery && money('fee', t('shipping.fee'), t('shipping.feeHint'), t('shipping.example', { amount: format.number(15_000) }))}
            {form.delivery && money('freeFrom', t('shipping.freeFrom'), t('shipping.freeFromHint'), t('shipping.example', { amount: format.number(300_000) }))}
            {example && (
              <p className="form-cols__full shipping__example" aria-live="polite">
                {example}
              </p>
            )}
            {!!error && (
              <div className="form-cols__full">
                <ErrorBox error={error} />
              </div>
            )}
            {canEdit && (
              <div className="actions">
                <button className="btn">{busy ? common('saving') : t('shipping.save')}</button>
                <SaveStatus saved={saved} dirty={dirty} failed={false} />
              </div>
            )}
          </fieldset>
        </form>
      )}
    </section>
  );
}
