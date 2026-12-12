'use client';
import { BOOKING_STATUS_LABELS, type BookingSettings, type BookingStatus, type ManageBooking } from '@saas/schema';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { BOOKING_FILTERS, DEFAULT_BOOKING_SETTINGS, WEEKDAYS, bookingActions, bookingTime, canReschedule, confirmQuestion, emptyBookings, rescheduledNotice, timing, type BookingFilter } from '../lib/bookings';
import { bookingSettingsErrors } from '../lib/settings-validation';
import { api } from '../../../lib/client';
import { confirmDiscard, confirmLeave } from '../../../lib/dirty';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { AddBooking } from './AddBooking';
import { RescheduleBooking } from './RescheduleBooking';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';

const BASE = '/api/proxy/manage/bookings';
const REFRESH_MS = 30_000;

export function Bookings() {
  const { shop } = useShop();
  const [view, setView] = useState<'list' | 'settings'>('list');
  const [settings, setSettings] = useState<BookingSettings | null>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('muc') === 'cai-dat') setView('settings');
  }, []);

  useEffect(() => {
    api<{ settings: BookingSettings | null }>(`${BASE}/settings`, { merchantId: shop.id }).then((d) => setSettings(d.settings), setError);
  }, [shop.id]);

  return (
    <div className="stack bookings-page">
      <div className="head">
        <h1>Lịch hẹn</h1>
      </div>
      <div className="tabs">
        <button type="button" aria-pressed={view === 'list'} onClick={() => view !== 'list' && confirmLeave() && setView('list')}>
          Danh sách
        </button>
        <button type="button" aria-pressed={view === 'settings'} onClick={() => view !== 'settings' && confirmLeave() && setView('settings')}>
          Cài đặt đặt lịch
        </button>
      </div>
      <ErrorBox error={error} />
      {view === 'list' ? (
        <>
          {settings !== undefined && !settings?.enabled && (
            <div className="alert">Đặt lịch online đang tắt, khách chưa đặt được. Bật ở mục “Cài đặt đặt lịch”.</div>
          )}
          <List merchantId={shop.id} staff={settings?.staff ?? []} />
        </>
      ) : settings === undefined ? (
        !error && <p>Đang tải cài đặt…</p>
      ) : (
        <Settings merchantId={shop.id} canEdit={shop.role !== 'STAFF'} saved={settings} onSaved={setSettings} />
      )}
    </div>
  );
}

function List({ merchantId, staff }: { merchantId: string; staff: BookingSettings['staff'] }) {
  const [filter, setFilter] = useState<BookingFilter>('open');
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [moveDirty, setMoveDirty] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [items, setItems] = useState<ManageBooking[]>();
  const [asking, setAsking] = useState<{ id: string; next: BookingStatus }>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const activeLoad = useRef<(() => Promise<void>) | null>(null);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const r = await api<{ items: ManageBooking[] }>(`${BASE}?filter=${filter}`, { merchantId });
      // Đổi bộ lọc giữa chừng thì bỏ kết quả cũ.
      if (ticket !== latest.current) return;
      setItems(r.items);
      setError(undefined);
    } catch (e) {
      if (ticket === latest.current) setError(e);
    }
  }, [filter, merchantId]);

  useLayoutEffect(() => {
    activeLoad.current = load;
    return () => {
      latest.current++;
      activeLoad.current = null;
    };
  }, [load]);

  useEffect(() => {
    setItems(undefined);
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function change(id: string, status: BookingStatus) {
    setAsking(undefined);
    setNotice(undefined);
    setBusy(true);
    setError(undefined);
    try {
      await api(`${BASE}/${id}/status`, { method: 'PUT', json: { status }, merchantId });
      await activeLoad.current?.();
    } catch (e) {
      await activeLoad.current?.();
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  function onAdded(b: ManageBooking) {
    setAdding(false);
    setNotice(`Đã thêm lịch ${b.code} lúc ${bookingTime(b.startsAt)}.`);
    if (filter === 'open') void load();
    else setFilter('open');
  }

  function onMoved(b: ManageBooking) {
    setMoving(undefined);
    setNotice(rescheduledNotice(b));
    void load();
  }

  return (
    <>
      {adding ? (
        <AddBooking merchantId={merchantId} staff={staff} onAdded={onAdded} onCancel={() => setAdding(false)} />
      ) : (
        <div className="actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setNotice(undefined);
              setAdding(true);
            }}
          >
            Thêm lịch
          </button>
        </div>
      )}
      {notice && (
        <StatusNotice>
          {notice}
        </StatusNotice>
      )}
      <div className="tabs booking-filters" aria-label="Lọc trạng thái lịch hẹn">
        {BOOKING_FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value}
            onClick={() => {
              if (f.value === filter || !confirmDiscard(moveDirty)) return;
              setMoving(undefined);
              setFilter(f.value);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} />
      {!items ? (
        !error && <p>Đang tải lịch hẹn…</p>
      ) : !items.length ? (
        <div className="card muted">{emptyBookings(filter)}</div>
      ) : (
        <ul className="list">
          {items.map((b) => {
            const when = timing(b);
            const actions = bookingActions(b);
            return (
              <li key={b.id} className="card order">
                <div className="order__head">
                  <strong>{bookingTime(b.startsAt)}</strong>
                  <span className={`badge badge--${b.status}`}>{BOOKING_STATUS_LABELS[b.status]}</span>
                  {when === 'soon' && <span className="badge badge--soon">Sắp đến giờ, nên gọi nhắc</span>}
                  {when === 'past' && <span className="badge badge--soon">Đã qua giờ hẹn</span>}
                </div>
                <div>
                  <p>
                    {b.serviceName} · {b.durationMin} phút · {b.price.toLocaleString('vi-VN')}đ{b.staffName && ` · ${b.staffName}`}
                  </p>
                  <p>
                    {b.customer.name}
                    {b.customer.phone && (
                      <>
                        {' '}
                        · <a href={`tel:${b.customer.phone}`}>{b.customer.phone}</a>
                      </>
                    )}
                  </p>
                  {b.note && <p className="muted">Ghi chú: {b.note}</p>}
                  <p className="muted">
                    Mã {b.code}
                    {b.source === 'shop' && ' · Cửa hàng thêm'}
                    {b.rescheduled && ' · Đã đổi giờ'}
                  </p>
                </div>
                {moving === b.id && canReschedule(b) ? (
                  <RescheduleBooking merchantId={merchantId} booking={b} staff={staff} onDone={onMoved} onCancel={() => setMoving(undefined)} onDirtyChange={setMoveDirty} />
                ) : asking?.id === b.id ? (
                  <div className="actions">
                    <span>{confirmQuestion(b, asking.next)}</span>
                    <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void change(b.id, asking.next)}>
                      {asking.next === 'no_show' ? 'Khách không đến' : 'Hủy lịch'}
                    </button>
                    <button type="button" className="btn btn--ghost" onClick={() => setAsking(undefined)}>
                      Giữ nguyên
                    </button>
                  </div>
                ) : (
                  actions.length > 0 && (
                    <div className="actions">
                      {actions.map((a) => (
                        <button key={a.next} type="button" className={a.confirm ? 'btn btn--link' : 'btn'} disabled={busy} onClick={() => (a.confirm ? setAsking({ id: b.id, next: a.next }) : void change(b.id, a.next))}>
                          {a.label}
                        </button>
                      ))}
                      {canReschedule(b) && (
                        <button
                          type="button"
                          className="btn btn--link"
                          disabled={busy}
                          onClick={() => {
                            if (!confirmDiscard(moveDirty)) return;
                            setNotice(undefined);
                            setAsking(undefined);
                            setMoving(b.id);
                          }}
                        >
                          Đổi giờ
                        </button>
                      )}
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

interface StaffRow {
  key: string;
  id?: string;
  name: string;
  active: boolean;
}
const rows = (s: BookingSettings): StaffRow[] => s.staff.map((m) => ({ key: m.id, ...m }));
const hourOptions = Array.from({ length: 24 }, (_, value) => String(value).padStart(2, '0'));
const minuteOptions = Array.from({ length: 60 }, (_, value) => String(value).padStart(2, '0'));

function BookingTimeFields({ name, label, initial, disabled, error }: { name: 'openTime' | 'closeTime'; label: string; initial: string; disabled: boolean; error?: string }) {
  const [hour, minute] = initial.split(':');
  return (
    <fieldset className="booking-time" disabled={disabled}>
      <legend>{label}</legend>
      <div className="booking-time__parts">
        <label className="field">
          <span>Giờ</span>
          <select name={`${name}Hour`} defaultValue={hour} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined}>
            {hourOptions.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <span className="booking-time__separator" aria-hidden="true">:</span>
        <label className="field">
          <span>Phút</span>
          <select name={`${name}Minute`} defaultValue={minute} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined}>
            {minuteOptions.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="field-error" id={`${name}-error`} role="alert">{error}</p>}
    </fieldset>
  );
}

function Settings({ merchantId, canEdit, saved, onSaved }: { merchantId: string; canEdit: boolean; saved: BookingSettings | null; onSaved: (s: BookingSettings) => void }) {
  const initial = saved ?? DEFAULT_BOOKING_SETTINGS;
  const [staff, setStaff] = useState(() => rows(initial));
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const added = useRef(0);
  const unsaved = useFormUnsaved();
  const locked = !canEdit || busy;

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const submittedStaff = staff.filter((s) => s.id || s.name.trim());
  const errorId = (name: string) => `booking-${name.replaceAll('.', '-')}-error`;
  const fieldProps = (name: string) => ({
    'aria-invalid': !!fieldErrors[name],
    'aria-describedby': fieldErrors[name] ? errorId(name) : undefined,
  });
  const fieldError = (name: string) => fieldErrors[name] && <p className="field-error" id={errorId(name)} role="alert">{fieldErrors[name]}</p>;

  function values(form: HTMLFormElement) {
    const f = new FormData(form);
    const value = (name: string) => String(f.get(name) ?? '');
    const time = (name: 'openTime' | 'closeTime') => `${value(`${name}Hour`)}:${value(`${name}Minute`)}`;
    return {
      enabled: f.has('enabled'),
      openDays: f.getAll('openDays').map(Number),
      openTime: time('openTime'), closeTime: time('closeTime'),
      stepMinutes: Number(value('stepMinutes')), leadMinutes: Number(value('leadMinutes')),
      maxDaysAhead: Number(value('maxDaysAhead')),
      capacity: f.has('capacity') ? Number(value('capacity')) : initial.capacity,
      reminderMinutes: Number(value('reminderMinutes')),
      staff: submittedStaff.map(({ id, name, active }) => ({ ...(id ? { id } : {}), name, active })),
    };
  }

  function validateBlur(target: EventTarget) {
    if (locked || !formRef.current || !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    const name = target.name.replace(/(Hour|Minute)$/, '');
    const errors = bookingSettingsErrors(values(formRef.current));
    // Recheck dependent close time when opening time changes; never validate during typing.
    const names = name === 'openTime' ? [name, 'closeTime'] : [name];
    setFieldErrors(previous => {
      const next = { ...previous };
      for (const key of names) { delete next[key]; if (errors[key]) next[key] = errors[key]; }
      return next;
    });
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const json = values(e.currentTarget);
    const errors = bookingSettingsErrors(json);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      const name = Object.keys(errors)[0]!;
      const control = e.currentTarget.elements.namedItem(name === 'openTime' || name === 'closeTime' ? `${name}Hour` : name);
      if (control instanceof HTMLElement) control.focus();
      else if (control instanceof RadioNodeList) (control[0] as HTMLElement | undefined)?.focus();
      return;
    }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await api<{ settings: BookingSettings }>(`${BASE}/settings`, { method: 'PUT', merchantId, json });
      onSaved(r.settings);
      setStaff(rows(r.settings));
      unsaved.clear();
      setNotice('Đã lưu cài đặt đặt lịch.');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const quantity = (name: string, label: string, unit: string, value: number, max: number) => (
    <label className="field">
      <span>{label}</span>
      <span className="booking-settings__quantity">
        <input type="number" name={name} disabled={locked} required min={1} max={max} defaultValue={value} {...fieldProps(name)} />
        <span>{unit}</span>
      </span>
      {fieldError(name)}
    </label>
  );
  const select = (name: string, label: string, value: number, options: [number, string][]) => (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={value} disabled={locked} {...fieldProps(name)}>
        {(options.some(([v]) => v === value) ? options : [...options, [value, `${value} phút`] as [number, string]]).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      {fieldError(name)}
    </label>
  );
  const patch = (key: string, next: Partial<StaffRow>) => setStaff((list) => list.map((s) => (s.key === key ? { ...s, ...next } : s)));

  return (
    <form ref={formRef} className="card booking-settings" noValidate aria-busy={busy} onSubmit={save} onBlur={(e) => {
      // Submitting validates the entire form; avoid moving the button between pointerdown and click.
      if (e.relatedTarget instanceof HTMLButtonElement && e.relatedTarget.type === 'submit') return;
      validateBlur(e.target);
    }} onChange={(e) => { setNotice(undefined); unsaved.onChange(e); }}>
      {!canEdit && <p className="muted">Chủ cửa hàng hoặc quản trị viên thay đổi cài đặt này.</p>}
      <section className="booking-settings__section" aria-labelledby="booking-hours-heading">
        <div className="booking-settings__heading">
          <h2 id="booking-hours-heading">Lịch nhận hẹn</h2>
          <label className="check booking-settings__enabled">
            <input type="checkbox" name="enabled" defaultChecked={initial.enabled} disabled={locked} /> Nhận đặt lịch trong Mini App
          </label>
        </div>
        <fieldset className="booking-settings__days" disabled={locked}>
          <legend>Ngày mở cửa</legend>
          <div className="booking-settings__week">
            {WEEKDAYS.map(([value, label]) => (
              <label key={value} className="booking-settings__day">
                <input className="sr-only" type="checkbox" name="openDays" value={value} aria-label={value === 0 ? 'Chủ nhật' : `Thứ ${value + 1}`} defaultChecked={initial.openDays.includes(value)} {...fieldProps('openDays')} />
                <span aria-hidden="true">{label}</span>
              </label>
            ))}
          </div>
          {fieldError('openDays')}
        </fieldset>
        <div className="booking-settings__grid booking-settings__grid--time">
          <BookingTimeFields name="openTime" label="Giờ mở cửa" initial={initial.openTime} disabled={locked} error={fieldErrors.openTime} />
          <BookingTimeFields name="closeTime" label="Giờ đóng cửa" initial={initial.closeTime} disabled={locked} error={fieldErrors.closeTime} />
        </div>
      </section>
      <section className="booking-settings__section" aria-labelledby="booking-rules-heading">
        <h2 id="booking-rules-heading">Quy tắc đặt lịch</h2>
        <div className="booking-settings__grid">
          {select('stepMinutes', 'Khoảng cách khung giờ', initial.stepMinutes, [[15, '15 phút'], [30, '30 phút'], [60, '60 phút']])}
          {select('leadMinutes', 'Đặt trước tối thiểu', initial.leadMinutes, [[0, 'Không giới hạn'], [60, '1 giờ'], [180, '3 giờ'], [1440, '1 ngày']])}
          {quantity('maxDaysAhead', 'Đặt trước tối đa', 'ngày', initial.maxDaysAhead, 60)}
          {select('reminderMinutes', 'Email nhắc trước', initial.reminderMinutes, [[0, 'Không nhắc'], [60, '1 giờ'], [120, '2 giờ'], [1440, '1 ngày']])}
        </div>
        <p className="booking-settings__hint">Bật gửi email ở trang Thông báo. Chỉ lịch đã xác nhận mới được nhắc và hệ thống bỏ qua lịch đã qua mốc nhắc.</p>
      </section>
      <section className="booking-settings__section" aria-labelledby="booking-staff-heading">
        <div className="booking-settings__heading">
          <h2 id="booking-staff-heading">Nhân viên và sức chứa</h2>
          {canEdit && (
            <button type="button" className="btn btn--ghost" disabled={busy || staff.length >= 30} onClick={() => {
              unsaved.mark();
              setStaff((l) => [...l, { key: `new-${++added.current}`, name: '', active: true }]);
            }}>
              Thêm nhân viên
            </button>
          )}
        </div>
        {staff.map((s) => (
          <div key={s.key} className="staff-row">
            <label className="field">
              <span>Tên nhân viên</span>
              <input name={`staff.${submittedStaff.findIndex(item => item.key === s.key)}.name`} value={s.name} maxLength={60} required={!!s.id} disabled={locked} onChange={(e) => patch(s.key, { name: e.target.value })} {...fieldProps(`staff.${submittedStaff.findIndex(item => item.key === s.key)}.name`)} />
              {fieldError(`staff.${submittedStaff.findIndex(item => item.key === s.key)}.name`)}
            </label>
            <label className="check">
              <input type="checkbox" checked={s.active} disabled={locked} onChange={(e) => patch(s.key, { active: e.target.checked })} /> Đang làm
            </label>
          </div>
        ))}
        {staff.some((s) => s.active) ? (
          <p className="booking-settings__hint">Mỗi nhân viên đang làm nhận một khách tại một thời điểm.</p>
        ) : (
          <div className="booking-settings__grid">
            {quantity('capacity', 'Số khách phục vụ cùng lúc', 'khách', initial.capacity, 50)}
          </div>
        )}
      </section>
      <ErrorBox error={error} />
      <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>
      {busy && <p role="status">Đang lưu cài đặt…</p>}
      {canEdit && (
        <div className="booking-settings__footer">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu cài đặt đặt lịch'}
          </button>
        </div>
      )}
    </form>
  );
}
