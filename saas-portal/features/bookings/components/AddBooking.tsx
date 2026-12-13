'use client';
import { vnDate, type BookingSettings, type ManageBooking } from '@saas/schema';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { checkShopBooking, refFor, shopBookingErrors, shopDateRange, type ShopBookingFields, type ShopBookingRef } from '../lib/bookings';
import { api, ApiFail } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { ErrorBox } from '../../../components/ui/ui';
import { fieldName, SelectMenu } from '../../../components/ui/SelectMenu';

interface Service {
  id: string;
  title: string;
  visible: boolean;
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

  useEffect(() => {
    api<Service[]>('/api/proxy/manage/content/service', { merchantId }).then((list) => setServices(list.filter((s) => s.visible)), setError);
  }, [merchantId]);

  const fieldsOf = (form: HTMLFormElement): ShopBookingFields => {
    const f = new FormData(form);
    const value = (name: string) => String(f.get(name) ?? '');
    return { serviceId: value('serviceId'), date: value('date'), time: value('time'), staffId: value('staffId'), name: value('name'), phone: value('phone'), note: value('note') };
  };
  const id = (name: string) => `${uid}-${name}`;
  const control = (name: keyof ShopBookingFields) => ({ id: id(name), name, disabled: busy, 'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? id(`${name}-error`) : undefined });
  const choice = (name: keyof ShopBookingFields) => ({ name, 'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? id(`${name}-error`) : undefined });
  const labelText = (text: string, required = false) => <>{text} {required ? <span className="booking-add__required" aria-hidden="true">*</span> : <span className="booking-add__optional">(Không bắt buộc)</span>}</>;
  const label = (name: keyof ShopBookingFields, text: string, required = false) => <label htmlFor={id(name)}>{labelText(text, required)}</label>;
  const fieldError = (name: keyof ShopBookingFields) => errors[name] && <p className="field-error" id={id(`${name}-error`)} role="alert">{errors[name]}</p>;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    const fields = fieldsOf(e.currentTarget);
    const next = shopBookingErrors(fields, range);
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
        if (err.code === 'SERVICE_UNAVAILABLE') serverErrors.serviceId = 'Dịch vụ này không còn nhận đặt. Chọn dịch vụ khác.';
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
      const next = shopBookingErrors(fieldsOf(e.currentTarget), range);
      setErrors(previous => ({ ...previous, [name]: next[name] }));
    }}>
      <div>
        <h2 id={id('title')}>Thêm lịch cho khách</h2>
        <p className="muted">Dùng khi khách gọi điện hoặc đến trực tiếp. Lịch được xác nhận ngay và giữ chỗ.</p>
        <p className="booking-add__hint">Dấu * là trường bắt buộc. Các trường khác có thể để trống.</p>
      </div>
      {services && !services.length && <div className="alert">Chưa có dịch vụ đang hiển thị. Thêm ở mục “Dịch vụ” trước.</div>}
      <fieldset className="booking-add__group">
        <legend>Lịch hẹn</legend>
        <SelectMenu {...choice('serviceId')} label={labelText('Dịch vụ', true)} required disabled={busy || !services?.length} defaultValue=""
          placeholder={services ? 'Chọn dịch vụ' : 'Đang tải dịch vụ…'}
          options={services?.map((s) => ({ value: s.id, label: `${s.title} · ${s.data.durationMin ?? 60} phút` })) ?? []}>
          {fieldError('serviceId')}
        </SelectMenu>
        <div className="booking-add__grid">
          <div className="field">
            {label('date', 'Ngày hẹn', true)}
            <input {...control('date')} type="date" required defaultValue={vnDate(new Date())} min={range.min} max={range.max} />
            {fieldError('date')}
          </div>
          <div className="field">
            {label('time', 'Giờ hẹn', true)}
            <input {...control('time')} type="time" required />
            {fieldError('time')}
          </div>
        </div>
        {active.length > 0 && <SelectMenu {...choice('staffId')} label={labelText('Nhân viên')} disabled={busy} defaultValue=""
          options={[{ value: '', label: 'Ai rảnh cũng được' }, ...active.map((s) => ({ value: s.id, label: s.name }))]}>
          {fieldError('staffId')}
        </SelectMenu>}
      </fieldset>
      <fieldset className="booking-add__group">
        <legend>Thông tin khách</legend>
        <div className="booking-add__grid">
          <div className="field">
            {label('name', 'Tên khách', true)}
            <input {...control('name')} type="text" required maxLength={80} autoComplete="section-booking-customer name" />
            {fieldError('name')}
          </div>
          <div className="field">
            {label('phone', 'Số điện thoại')}
            <input {...control('phone')} type="tel" inputMode="tel" maxLength={20} autoComplete="section-booking-customer tel" />
            {fieldError('phone')}
          </div>
        </div>
        <div className="field">
          {label('note', 'Ghi chú')}
          <textarea {...control('note')} rows={3} maxLength={500} autoComplete="off" />
          {fieldError('note')}
        </div>
      </fieldset>
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" className="btn" disabled={busy || !services?.length}>{busy ? 'Đang tạo lịch…' : 'Tạo lịch hẹn'}</button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onCancel}>Đóng</button>
      </div>
      <span className="sr-only" role="status">{busy ? 'Đang tạo lịch hẹn, vui lòng chờ.' : ''}</span>
    </form>
  );
}
