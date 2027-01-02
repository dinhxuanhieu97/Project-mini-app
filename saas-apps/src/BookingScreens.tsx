import { ServiceList, formatVnd, type BlockData } from '@saas/blocks';
import { BOOKING_STATUS_LABELS, type BookingReceipt } from '@saas/schema';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { bookingTime, checkBooking, dayLabel, loadBooking, loadBookingOptions, loadSlots, submitBooking, type BookingErrors, type BookingForm } from './booking';
import { ACCOUNT_COPY, BOOKING_COPY as COPY } from './shop-copy';

type Service = NonNullable<BlockData['services']>[number];

const facts = (s: Service) => [s.durationMin !== undefined && `${s.durationMin} phút`, s.sessions !== undefined && `${s.sessions} buổi`].filter(Boolean).join(' · ');

export function ServicesScreen({ services, onOpen, onBook }: { services: Service[]; onOpen: (id: string) => void; onBook: (id: string) => void }) {
  return (
    <div className="rt-scroll">
      <ServiceList services={services} onOpen={onOpen} onBook={onBook} />
    </div>
  );
}

interface Props {
  apiUrl: string;
  merchantId: string;
  service: Service | undefined;
  form: BookingForm;
  onForm: (form: BookingForm) => void;
  onBrowse: () => void;
  onBooked: (ref: string, receipt: BookingReceipt) => void;
  /** Mở trang Chính sách dữ liệu trong app (T6). */
  onPrivacy?: () => void;
}

export function BookingScreen({ apiUrl, merchantId, service, form, onForm, onBrowse, onBooked, onPrivacy }: Props) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadBookingOptions>>>();
  const options = result?.ok ? result.data : undefined;
  const [date, setDate] = useState<string>();
  const [staffId, setStaffId] = useState('');
  const [slots, setSlots] = useState<Awaited<ReturnType<typeof loadSlots>>>();
  const [time, setTime] = useState<string>();
  const [errors, setErrors] = useState<BookingErrors>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const serviceId = service?.id;
  // Mã của lần đặt này: gửi lại cùng lựa chọn (mất mạng) không tạo trùng, đổi lựa chọn là lịch khác.
  const ref = useMemo(() => crypto.randomUUID(), [serviceId, date, time, staffId]);

  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    void loadBookingOptions(apiUrl, merchantId).then((r) => {
      if (cancelled) return;
      setResult(r);
      const o = r.ok ? r.data : undefined;
      setDate((d) => (d && o?.dates.includes(d) ? d : o?.dates[0]));
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, round]);

  useEffect(() => {
    if (!serviceId || !date || !options?.enabled) return;
    let cancelled = false;
    setSlots(undefined);
    void loadSlots(apiUrl, { merchantId, serviceId, date, staffId: staffId || undefined }).then((list) => {
      if (cancelled) return;
      setSlots(list);
      setTime((t) => (t && list.ok && list.data.includes(t) ? t : undefined));
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, serviceId, date, staffId, options]);

  const message = !service ? COPY.gone : result && !result.ok ? result.message : options && !options.enabled ? COPY.closed : undefined;
  if (message || !service || !options) {
    return (
      <div className="rt-center" role="status">
        {message ?? COPY.loading}
        {result && !result.ok ? (
          <button type="button" className="blk-button" onClick={() => setRound((n) => n + 1)}>
            {COPY.retry}
          </button>
        ) : (
          message && (
            <button type="button" className="blk-button" onClick={onBrowse}>
              {COPY.browse}
            </button>
          )
        )}
      </div>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !date) return;
    const found = checkBooking(form);
    setErrors(found);
    if (!time) return setFailure(COPY.pickTime);
    setFailure(undefined);
    if (Object.keys(found).length) return;
    setBusy(true);
    const r = await submitBooking(apiUrl, merchantId, {
      clientRef: ref,
      serviceId: service!.id,
      date,
      time,
      ...(staffId ? { staffId } : {}),
      customer: { name: form.name, phone: form.phone },
      ...(form.note.trim() ? { note: form.note } : {}),
    });
    setBusy(false);
    if (r.ok) return onBooked(ref, r.receipt);
    setFailure(r.message);
    if (r.stale) setRound((n) => n + 1);
  }

  const field = (name: keyof BookingForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => {
    const error = errors[name as keyof BookingErrors];
    return (
      <label className="rt-field">
        <span>{label}</span>
        <input {...props} name={name} value={form[name]} aria-invalid={!!error} onChange={(e) => (setErrors((x) => ({ ...x, [name]: undefined })), onForm({ ...form, [name]: e.target.value }))} />
        {error && <small className="rt-warn">{error}</small>}
      </label>
    );
  };

  return (
    <form className="rt-form" onSubmit={submit} noValidate>
      <div className="rt-scroll">
        <section className="rt-section">
          <strong>{service.name}</strong>
          <p className="blk-note">{[facts(service), service.price !== undefined && formatVnd(service.price)].filter(Boolean).join(' · ')}</p>
        </section>
        {options.staff.length > 0 && (
          <section className="rt-section">
            <label className="rt-field">
              <span>{COPY.staff}</span>
              <select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                <option value="">{COPY.anyStaff}</option>
                {options.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </section>
        )}
        <section className="rt-section">
          <h2>{COPY.day}</h2>
          <div className="rt-days">
            {options.dates.map((d) => (
              <button key={d} type="button" className="rt-pick" aria-pressed={d === date} onClick={() => setDate(d)}>
                <small>{dayLabel(d).weekday}</small>
                <span>{dayLabel(d).day}</span>
              </button>
            ))}
          </div>
          <h2 className="rt-slots__title">{COPY.time}</h2>
          {slots === undefined && date ? (
            <p className="blk-note">{COPY.loadingSlots}</p>
          ) : slots && !slots.ok ? (
            <>
              <p className="rt-warn">{slots.message}</p>
              <button type="button" className="blk-button" onClick={() => setRound((n) => n + 1)}>{COPY.retry}</button>
            </>
          ) : !slots?.data.length ? (
            <p className="blk-note">{COPY.full}</p>
          ) : (
            <div className="rt-slots">
              {slots.data.map((t) => (
                <button key={t} type="button" className="rt-pick" aria-pressed={t === time} onClick={() => (setTime(t), setFailure(undefined))}>
                  {t}
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="rt-section">
          <h2>{COPY.contact}</h2>
          {field('name', COPY.name, { autoComplete: 'name', maxLength: 80, required: true, placeholder: COPY.nameHint })}
          {field('phone', COPY.phone, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: 20, required: true, placeholder: COPY.phoneHint })}
          {field('note', COPY.note, { maxLength: 500, placeholder: COPY.noteHint })}
          <p className="blk-note">
            {COPY.privacy}{' '}
            {onPrivacy && (
              <button type="button" className="rt-link rt-link--inline" onClick={onPrivacy}>
                {ACCOUNT_COPY.privacy}
              </button>
            )}
          </p>
        </section>
      </div>
      <div className="rt-buybar">
        {failure && (
          <p className="rt-warn" role="alert">
            {failure}
          </p>
        )}
        <button type="submit" className="blk-button blk-button--block" disabled={busy}>
          {busy ? COPY.sending : time && date ? `${COPY.book} · ${time} ${dayLabel(date).day}` : COPY.book}
        </button>
      </div>
    </form>
  );
}

export function BookingCard({ booking, hidePrice }: { booking: BookingReceipt; hidePrice?: boolean }) {
  return (
    <section className="rt-section">
      <div className="rt-total rt-total--row">
        <strong>{booking.code}</strong>
        <span className={`rt-status rt-status--${booking.status}`}>{BOOKING_STATUS_LABELS[booking.status]}</span>
      </div>
      <p className="rt-service__when">{bookingTime(booking.startsAt)}</p>
      {booking.rescheduled && (booking.status === 'new' || booking.status === 'confirmed') && <p className="rt-moved">{COPY.moved}</p>}
      <div className="rt-total rt-total--row">
        <span>
          {booking.serviceName} · {booking.durationMin} phút
          {booking.staffName && ` · ${booking.staffName}`}
        </span>
        {!hidePrice && <span>{formatVnd(booking.price)}</span>}
      </div>
    </section>
  );
}

export function BookingPlaced({ receipt, hidePrice, onMine, onBrowse }: { receipt: BookingReceipt; hidePrice?: boolean; onMine: () => void; onBrowse: () => void }) {
  return (
    <>
      <div className="rt-scroll">
        <div className="rt-done" role="status">
          <div className="rt-done__tick" aria-hidden="true">
            ✓
          </div>
          <h2 className="rt-error__title">{COPY.doneTitle}</h2>
          <p className="rt-error__body">{COPY.doneBody}</p>
        </div>
        <BookingCard booking={receipt} hidePrice={hidePrice} />
      </div>
      <div className="rt-buybar rt-buybar--split">
        <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={onMine}>
          {COPY.mine}
        </button>
        <button type="button" className="blk-button blk-button--block" onClick={onBrowse}>
          {COPY.browse}
        </button>
      </div>
    </>
  );
}

/** Lịch đặt trên thiết bị này, hiện trên đầu trang đơn hàng. */
export function MyBookings({ apiUrl, merchantId, refs, hidePrice }: { apiUrl: string; merchantId: string; refs: string[]; hidePrice?: boolean }) {
  const [state, setState] = useState<{ bookings: BookingReceipt[]; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const key = refs.join(',');

  useEffect(() => {
    let cancelled = false;
    void Promise.all((key ? key.split(',') : []).map((ref) => loadBooking(apiUrl, merchantId, ref))).then((results) => {
      if (cancelled) return;
      setState({ bookings: results.flatMap((r) => (r ? [r] : [])), failed: results.includes(undefined) });
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, key, attempt]);

  if (!refs.length) return null;
  return (
    <div>
      <div className="rt-section rt-service">
        <h2>{COPY.mine}</h2>
        <button type="button" className="blk-button" onClick={() => setAttempt((n) => n + 1)}>
          {COPY.refresh}
        </button>
      </div>
      {!state ? <p className="rt-section blk-note">{COPY.loading}</p> : state.failed && <p className="rt-section rt-warn">{COPY.loadError}</p>}
      {state?.bookings.map((b) => (
        <BookingCard key={b.code} booking={b} hidePrice={hidePrice} />
      ))}
    </div>
  );
}
