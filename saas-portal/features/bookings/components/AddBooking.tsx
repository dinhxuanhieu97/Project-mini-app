'use client';
import { vnDate, type BookingSettings, type ManageBooking } from '@saas/schema';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { checkShopBooking, refFor, shopBookingErrors, shopDateRange, type ShopBookingFields, type ShopBookingRef } from '../lib/bookings';
import { api, ApiFail } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { ErrorBox } from '../../../components/ui/ui';
import { fieldName, SelectMenu } from '../../../components/ui/SelectMenu';

interface Service {
  id: string;
  title: string;
  visible: boolean;
  /** `add`: dịch vụ demo chờ xuất bản, khách chưa đặt được. */
  staged?: 'add' | 'remove' | null;
  data: { price: number; durationMin?: number };
}

/** Shop tự ghi lịch cho khách gọi điện hoặc đến trực tiếp. */
export function AddBooking({ merchantId, staff, onAdded, onCancel }: { merchantId: string; staff: BookingSettings['staff']; onAdded: (b: ManageBooking) => void; onCancel: () => void }) {
  const [services, setServices] = useState<Service[]>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof ShopBookingFields, string>>>({});
  const ref = useRef<ShopBookingRef>(undefined);
  const saving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();
  const [range] = useState(() => shopDateRange(new Date()));
  const unsaved = useFormUnsaved();
  const t = useTranslations('bookings');
  const format = useFormat();
  const common = useTranslations('common');
  const ex = useTranslations('common.example');

  useEffect(() => {
    api<Service[]>('/api/proxy/manage/content/service', { merchantId }).then((list) => setServices(list.filter((s) => s.visible && s.staged !== 'add')), setError);
  }, [merchantId]);

  const fieldsOf = (form: HTMLFormElement): ShopBookingFields => {
    const f = new FormData(form);
    const value = (name: string) => String(f.get(name) ?? '');
    return { serviceId: value('serviceId'), date: value('date'), time: value('time'), staffId: value('staffId'), name: value('name'), phone: value('phone'), note: value('note') };
  };
  const id = (name: string) => `${uid}-${name}`;
  const control = (name: keyof ShopBookingFields) => ({ id: id(name), name, disabled: busy, 'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? id(`${name}-error`) : undefined });
  const choice = (name: keyof ShopBookingFields) => ({ name, 'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? id(`${name}-error`) : undefined });
  // Dấu * của ô bắt buộc do CSS tự thêm theo `required`; ở đây chỉ ghi chú ô được bỏ trống.
  const labelText = (text: string, required = false) => <>{text}{!required && <> <span className="booking-add__optional">{t('add.optional')}</span></>}</>;
  const label = (name: keyof ShopBookingFields, text: string, required = false) => <label htmlFor={id(name)}>{labelText(text, required)}</label>;
  const fieldError = (name: keyof ShopBookingFields) => errors[name] && <p className="field-error" id={id(`${name}-error`)} role="alert">{errors[name]}</p>;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    const fields = fieldsOf(e.currentTarget);
    const next = shopBookingErrors(fields, t, format, range);
    setErrors(next);
    setError(undefined);
    const first = Object.keys(next)[0];
    if (first) { (e.currentTarget.elements.namedItem(first) as HTMLElement | null)?.focus(); return; }
    ref.current = refFor(ref.current, fields, () => crypto.randomUUID());
    const checked = checkShopBooking(fields, ref.current.clientRef);
    if ('error' in checked) return setError(new Error(checked.error));
    saving.current = true;
    setBusy(true);
    try {
      const booking = await api<ManageBooking>('/api/proxy/manage/bookings', { method: 'POST', json: checked.body, merchantId });
      unsaved.clear();
      onAdded(booking);
    } catch (err) {
      const serverErrors: Partial<Record<keyof ShopBookingFields, string>> = {};
      if (err instanceof ApiFail) {
        if (err.code === 'SLOT_TAKEN') serverErrors.time = err.message;
        if (err.code === 'SERVICE_UNAVAILABLE') serverErrors.serviceId = t('add.serviceGone');
        for (const issue of err.issues) {
          const key = (issue.path[0] === 'customer' ? issue.path[1] : issue.path[0]) as keyof ShopBookingFields;
          if (key in fields) serverErrors[key] = issue.message;
        }
      }
      if (Object.keys(serverErrors).length) setErrors(serverErrors);
      else setError(err);
      saving.current = false;
      setBusy(false);
    }
  }

  const active = staff.filter((s) => s.active);

  return (
    <form ref={formRef} className="card stack booking-add" noValidate aria-labelledby={id('title')} aria-busy={busy} onSubmit={submit} onChange={unsaved.onChange} onBlur={(e) => {
      if (busy || (e.relatedTarget instanceof HTMLButtonElement && e.relatedTarget.type === 'submit')) return;
      const name = fieldName(e.target) as keyof ShopBookingFields | undefined;
      if (!name) return;
      const next = shopBookingErrors(fieldsOf(e.currentTarget), t, format, range);
      setErrors(previous => ({ ...previous, [name]: next[name] }));
    }}>
      <div>
        <h2 id={id('title')}>{t('add.title')}</h2>
        <p className="muted">{t('add.intro')}</p>
        <p className="booking-add__hint">{t('add.requiredHint')}</p>
      </div>
      {services && !services.length && <div className="alert">{t('add.noService')}</div>}
      <fieldset className="booking-add__group">
        <legend>{t('add.groupBooking')}</legend>
        <SelectMenu {...choice('serviceId')} label={labelText(t('add.service'), true)} required disabled={busy || !services?.length} defaultValue=""
          placeholder={t(services ? 'add.chooseService' : 'add.loadingServices')}
          options={services?.map((s) => ({ value: s.id, label: t('add.serviceOption', { title: s.title, n: s.data.durationMin ?? 60 }) })) ?? []}>
          {fieldError('serviceId')}
        </SelectMenu>
        <div className="booking-add__grid">
          <div className="field">
            {label('date', t('add.date'), true)}
            <input {...control('date')} type="date" required defaultValue={vnDate(new Date())} min={range.min} max={range.max} />
            {fieldError('date')}
          </div>
          <div className="field">
            {label('time', t('add.time'), true)}
            <input {...control('time')} type="time" required />
            {fieldError('time')}
          </div>
        </div>
        {active.length > 0 && <SelectMenu {...choice('staffId')} label={labelText(t('add.staff'))} disabled={busy} defaultValue=""
          options={[{ value: '', label: t('add.anyStaff') }, ...active.map((s) => ({ value: s.id, label: s.name }))]}>
          {fieldError('staffId')}
        </SelectMenu>}
      </fieldset>
      <fieldset className="booking-add__group">
        <legend>{t('add.groupCustomer')}</legend>
        <div className="booking-add__grid">
          <div className="field">
            {label('name', t('add.name'), true)}
            <input {...control('name')} placeholder={ex('personName')} type="text" required maxLength={80} autoComplete="section-booking-customer name" />
            {fieldError('name')}
          </div>
          <div className="field">
            {label('phone', t('add.phone'))}
            <input {...control('phone')} placeholder={ex('phone')} type="tel" inputMode="tel" maxLength={20} autoComplete="section-booking-customer tel" />
            {fieldError('phone')}
          </div>
        </div>
        <div className="field">
          {label('note', t('add.note'))}
          <textarea {...control('note')} placeholder={ex('bookingNote')} rows={3} maxLength={500} autoComplete="off" />
          {fieldError('note')}
        </div>
      </fieldset>
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" className="btn" disabled={busy || !services?.length}>{t(busy ? 'add.creating' : 'add.create')}</button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onCancel}>{common('close')}</button>
      </div>
      <span className="sr-only" role="status">{busy ? t('add.wait') : ''}</span>
    </form>
  );
}
