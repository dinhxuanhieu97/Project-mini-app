'use client';
import { FULFILLMENT_LABELS, type ManageShipping } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useShop } from '../../../components/layout/Shell';
import { SaveStatus } from '../../../components/ui/SaveStatus';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { api } from '../../../lib/client';
import { useUnsaved } from '../../../lib/useUnsaved';
import { readShippingForm, shippingExample, shippingToForm, tidyMoney, type ShippingErrors, type ShippingForm } from '../lib/shipping';

const URL = '/api/proxy/manage/shipping';

/** Thẻ Giao hàng ở trang Thông tin cửa hàng: khách nhận hàng bằng cách nào, phí bao nhiêu (S193). */
export function ShippingSettings() {
  const { shop, canEdit } = useShop();
  const [form, setForm] = useState<ShippingForm>();
  const [branches, setBranches] = useState(0);
  const [errors, setErrors] = useState<ShippingErrors>({});
  const [loadError, setLoadError] = useState<unknown>();
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  useUnsaved(dirty);

  const show = (s: ManageShipping) => {
    setForm(shippingToForm(s));
    setBranches(s.visibleBranches);
  };
  const load = useCallback(() => {
    setLoadError(undefined);
    api<ManageShipping>(URL, { merchantId: shop.id }).then(show, setLoadError);
  }, [shop.id]);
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
    const { input, errors: found } = readShippingForm(form);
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
        onBlur={() => setForm((f) => f && { ...f, [name]: tidyMoney(f[name]) })}
      />
      <small id={`ship-${name}-hint`} className={errors[name] ? 'field-error' : 'shipping__hint'}>
        {errors[name] ?? hint}
      </small>
    </div>
  );

  const example = form && shippingExample(form);
  return (
    <section className="card shipping" aria-labelledby="shipping-title">
      <h2 id="shipping-title">Giao hàng</h2>
      <p className="muted">Khách nhận hàng bằng cách nào và trả phí bao nhiêu. Khách thấy ngay sau khi lưu; đơn đã đặt giữ số cũ.</p>
      {!form ? (
        loadError ? (
          <LoadError error={loadError} onRetry={load} />
        ) : (
          <p>Đang tải…</p>
        )
      ) : (
        <form onSubmit={save} noValidate>
          <fieldset className="form-cols" disabled={busy || !canEdit}>
            <div className="form-cols__full" role="group" aria-label="Cách nhận hàng">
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
                  {FULFILLMENT_LABELS[m]}
                </label>
              ))}
              {errors.methods && (
                <p id="ship-methods-error" className="field-error" role="alert">
                  {errors.methods}
                </p>
              )}
              {form.pickup && branches === 0 && (
                <div className="alert alert--warn">
                  Chưa có chi nhánh nào đang hiện nên khách không biết tới đâu lấy. <Link href="/content/branch">Thêm chi nhánh</Link>
                </div>
              )}
            </div>
            {form.delivery && money('fee', 'Phí giao (đ)', 'Để trống nếu bạn báo phí riêng cho từng đơn. Nhập 0 nếu luôn miễn phí.', 'Ví dụ: 15.000')}
            {form.delivery && money('freeFrom', 'Miễn phí giao cho đơn từ (đ)', 'Tính trên tiền hàng. Để trống nếu không có.', 'Ví dụ: 300.000')}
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
                <button className="btn">{busy ? 'Đang lưu…' : 'Lưu giao hàng'}</button>
                <SaveStatus saved={saved} dirty={dirty} failed={false} />
              </div>
            )}
          </fieldset>
        </form>
      )}
    </section>
  );
}
