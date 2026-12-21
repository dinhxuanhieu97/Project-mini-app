'use client';
import { type BookingPage, type BookingSettings, type BookingStatus, type ManageBooking } from '@saas/schema';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { BOOKING_FILTERS, DEFAULT_BOOKING_SETTINGS, WEEKDAYS, bookingTime, canReschedule, confirmQuestion, dayGroup, emptyBookings, rescheduledNotice, type BookingFilter } from '../lib/bookings';
import { bookingSettingsErrors } from '../lib/settings-validation';
import { api } from '../../../lib/client';
import { BOOKING_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import { confirmDiscard, confirmLeave } from '../../../lib/dirty';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { AddBooking } from './AddBooking';
import { RescheduleBooking } from './RescheduleBooking';
import { BookingRow } from './BookingRow';
import { Icon } from '../../../components/ui/IconButton';
import { useShop } from '../../../components/layout/Shell';
import { fieldName, SelectMenu } from '../../../components/ui/SelectMenu';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';

const BASE = '/api/proxy/manage/bookings';
const REFRESH_MS = 30_000;

export function Bookings() {
  const { shop } = useShop();
  const [view, setView] = useState<'list' | 'settings'>('list');
  const [turnOn, setTurnOn] = useState(false);
  const [settings, setSettings] = useState<BookingSettings | null>();
  const [error, setError] = useState<unknown>();
  const canEdit = shop.role !== 'STAFF';

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('muc') === 'cai-dat') setView('settings');
  }, []);

  useEffect(() => {
    api<{ settings: BookingSettings | null }>(`${BASE}/settings`, { merchantId: shop.id }).then((d) => setSettings(d.settings), setError);
  }, [shop.id]);

  const openSettings = (enable = false) => {
    setTurnOn(enable);
    setView('settings');
  };

  return (
    <div className={view === 'list' ? 'stack stack--wide bookings-page' : 'stack bookings-page'}>
      {view === 'list' ? (
        <List merchantId={shop.id} staff={settings?.staff ?? []} off={settings !== undefined && !settings?.enabled} canEdit={canEdit} settingsError={error} onSettings={openSettings} />
      ) : (
        <>
          <div className="head">
            <h1>Cài đặt đặt lịch</h1>
            <button type="button" className="btn btn--plain" onClick={() => confirmLeave() && setView('list')}>
              <Icon icon="back" /> Danh sách lịch
            </button>
          </div>
          <ErrorBox error={error} />
          {settings === undefined ? (
            !error && <p>Đang tải cài đặt…</p>
          ) : (
            <Settings merchantId={shop.id} canEdit={canEdit} saved={settings} turnOn={turnOn} onSaved={setSettings} />
          )}
        </>
      )}
    </div>
  );
}

const PAST: { value: BookingFilter; label: string }[] = BOOKING_FILTERS.filter((f) => f.value !== 'open' && f.value !== 'overdue');

interface ListProps {
  merchantId: string;
  staff: BookingSettings['staff'];
  /** Khách chưa tự đặt được trên Mini App. */
  off: boolean;
  canEdit: boolean;
  settingsError: unknown;
  onSettings: (enable?: boolean) => void;
}

function List({ merchantId, staff, off, canEdit, settingsError, onSettings }: ListProps) {
  const [filter, setFilter] = useState<BookingFilter>('open');
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [moveDirty, setMoveDirty] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [items, setItems] = useState<ManageBooking[]>();
  const [next, setNext] = useState<string>();
  const [overdue, setOverdue] = useState(0);
  const pages = useRef(1);
  const [asking, setAsking] = useState<{ id: string; next: BookingStatus }>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const activeLoad = useRef<(() => Promise<void>) | null>(null);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      // Tải lại đủ số trang đang xem, để đổi trạng thái hay tự tải lại không làm mất phần "Xem thêm".
      const all: ManageBooking[] = [];
      let after: string | undefined;
      let overdueCount = 0;
      for (let page = 0; page < pages.current; page++) {
        const q = new URLSearchParams({ filter, ...(after ? { after } : {}) });
        const r = await api<BookingPage>(`${BASE}?${q}`, { merchantId });
        // Đổi bộ lọc giữa chừng thì bỏ kết quả cũ.
        if (ticket !== latest.current) return;
        all.push(...r.items);
        overdueCount = r.overdueCount;
        after = r.nextAfter;
        if (!after) break;
      }
      setItems(all);
      setNext(after);
      setOverdue(overdueCount);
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
    setNext(undefined);
    pages.current = 1;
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
      // Hỏi lại số đếm ở menu cả khi lỗi: lỗi thường do lịch đã bị người khác đổi (S348).
      await api(`${BASE}/${id}/status`, { method: 'PUT', json: { status }, merchantId }).finally(() => feedChanged(BOOKING_SUMMARY_URL));
      await activeLoad.current?.();
    } catch (e) {
      await activeLoad.current?.();
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function more() {
    pages.current++;
    setBusy(true);
    await load();
    setBusy(false);
  }

  function pick(value: BookingFilter) {
    if (value === filter || !confirmDiscard(moveDirty)) return;
    setMoving(undefined);
    setAsking(undefined);
    setFilter(value);
  }

  function onAdded(b: ManageBooking) {
    setAdding(false);
    setNotice(`Đã thêm lịch ${b.code} lúc ${bookingTime(b.startsAt)}.`);
    if (filter === 'open') void load();
    else setFilter('open');
  }

  // Tải lại ngay: người dùng có thể đóng form vì vừa được báo lịch đã bị người khác đổi.
  function onMoveClosed() {
    setMoving(undefined);
    void load();
  }

  function onMoved(b: ManageBooking) {
    setMoving(undefined);
    setNotice(rescheduledNotice(b));
    void load();
  }

  function startAdding() {
    setNotice(undefined);
    setAdding(true);
  }

  function startMoving(id: string) {
    if (!confirmDiscard(moveDirty)) return;
    setNotice(undefined);
    setAsking(undefined);
    setMoving(id);
  }

  const past = PAST.some((f) => f.value === filter);
  const groups: { key: string; label: string; sub: string; items: ManageBooking[] }[] = [];
  for (const b of items ?? []) {
    const day = dayGroup(b.startsAt);
    if (groups.at(-1)?.key !== day.key) groups.push({ ...day, items: [] });
    groups.at(-1)!.items.push(b);
  }

  return (
    <>
      <div className="head">
        <h1>Lịch hẹn</h1>
        <div className="actions">
          <button type="button" className="btn btn--plain btn--square" aria-label="Cài đặt đặt lịch" title="Cài đặt đặt lịch" onClick={() => confirmDiscard(moveDirty) && onSettings()}>
            <Icon icon="settings" />
          </button>
          {!adding && (
            <button type="button" className="btn" onClick={startAdding}>
              <Icon icon="plus" /> Thêm lịch
            </button>
          )}
        </div>
      </div>
      <ErrorBox error={settingsError} />
      {off && (
        <div className="booking-off">
          <Icon icon="info" />
          <p>Khách chưa tự đặt lịch được trên Mini App.{!canEdit && ' Nhờ chủ hoặc quản lý cửa hàng bật.'}</p>
          {canEdit && (
            <button type="button" className="btn btn--plain" onClick={() => confirmDiscard(moveDirty) && onSettings(true)}>
              Bật đặt lịch
            </button>
          )}
        </div>
      )}
      {adding && <AddBooking merchantId={merchantId} staff={staff} onAdded={onAdded} onCancel={() => setAdding(false)} />}
      {notice && <StatusNotice>{notice}</StatusNotice>}
      <div className="booking-seg" role="group" aria-label="Loại lịch">
        <button type="button" aria-pressed={filter === 'open'} onClick={() => pick('open')}>
          Sắp tới
        </button>
        <button type="button" aria-pressed={filter === 'overdue'} onClick={() => pick('overdue')}>
          Quá giờ
          {overdue > 0 && <span className="booking-seg__count">{overdue}</span>}
        </button>
        <button type="button" aria-pressed={past} onClick={() => !past && pick('done')}>
          Đã qua
        </button>
      </div>
      {past && (
        <div className="booking-past">
          <SelectMenu label="Loại lịch đã qua" hideLabel options={PAST} value={filter} onChange={(v) => pick(v as BookingFilter)} />
        </div>
      )}
      {error !== undefined && (
        <div className="booking-failed">
          <ErrorBox error={error} />
          <button type="button" className="btn btn--plain" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      {!items ? (
        !error && (
          <div className="booking-loading" role="status" aria-label="Đang tải lịch hẹn">
            <span />
            <span />
            <span />
          </div>
        )
      ) : !items.length ? (
        <div className="card booking-empty">
          <p className="muted">{emptyBookings(filter)}</p>
          {filter === 'open' && !adding && (
            <button type="button" className="btn" onClick={startAdding}>
              <Icon icon="plus" /> Thêm lịch
            </button>
          )}
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="booking-day">
            <h2>
              {g.label} <small>{g.sub}</small>
            </h2>
            <ul className="booking-list">
              {g.items.map((b) => (
                <BookingRow key={b.id} booking={b} busy={busy} onMain={(status) => void change(b.id, status)} onAsk={(status) => setAsking({ id: b.id, next: status })} onMove={() => startMoving(b.id)}>
                  {moving === b.id && canReschedule(b) ? (
                    <RescheduleBooking merchantId={merchantId} booking={b} staff={staff} onDone={onMoved} onCancel={onMoveClosed} onDirtyChange={setMoveDirty} />
                  ) : (
                    asking?.id === b.id && (
                      <div className="actions">
                        <span>{confirmQuestion(b, asking.next)}</span>
                        <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void change(b.id, asking.next)}>
                          {asking.next === 'no_show' ? 'Khách không đến' : 'Hủy lịch'}
                        </button>
                        <button type="button" className="btn btn--plain" onClick={() => setAsking(undefined)}>
                          Giữ nguyên
                        </button>
                      </div>
                    )
                  )}
                </BookingRow>
              ))}
            </ul>
          </section>
        ))
      )}
      {items && next && (
        <button type="button" className="btn btn--plain booking-more" disabled={busy} onClick={() => void more()}>
          Xem thêm
        </button>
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
const twoDigits = (length: number) => Array.from({ length }, (_, i) => ({ value: String(i).padStart(2, '0'), label: String(i).padStart(2, '0') }));
const hourOptions = twoDigits(24);
const minuteOptions = twoDigits(60);

function BookingTimeFields({ name, label, initial, disabled, error }: { name: 'openTime' | 'closeTime'; label: string; initial: string; disabled: boolean; error?: string }) {
  const [hour = '00', minute = '00'] = initial.split(':');
  return (
    <fieldset className="booking-time" disabled={disabled}>
      <legend>{label}</legend>
      <div className="booking-time__parts">
        <SelectMenu name={`${name}Hour`} label="Giờ" hideLabel options={hourOptions} defaultValue={hour} disabled={disabled} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined} />
        <span className="booking-time__separator" aria-hidden="true">:</span>
        <SelectMenu name={`${name}Minute`} label="Phút" hideLabel options={minuteOptions} defaultValue={minute} disabled={disabled} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined} />
      </div>
      {error && <p className="field-error" id={`${name}-error`} role="alert">{error}</p>}
    </fieldset>
  );
}

function Settings({ merchantId, canEdit, saved, turnOn, onSaved }: { merchantId: string; canEdit: boolean; saved: BookingSettings | null; turnOn: boolean; onSaved: (s: BookingSettings) => void }) {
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
    // Ô chọn tự dựng mất focus ở nút của nó, tên ô nằm ở data-field.
    const field = fieldName(target);
    if (locked || !formRef.current || field === undefined) return;
    const name = field.replace(/(Hour|Minute)$/, '');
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
    <SelectMenu name={name} label={label} defaultValue={String(value)} disabled={locked} {...fieldProps(name)}
      options={(options.some(([v]) => v === value) ? options : [...options, [value, `${value} phút`] as [number, string]]).map(([v, text]) => ({ value: String(v), label: text }))}>
      {fieldError(name)}
    </SelectMenu>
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
            <input type="checkbox" name="enabled" defaultChecked={initial.enabled || turnOn} disabled={locked} /> Nhận đặt lịch trong Mini App
          </label>
          {turnOn && !saved?.enabled && <p className="booking-settings__hint">Bấm “Lưu cài đặt đặt lịch” để bắt đầu nhận lịch.</p>}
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
        <div className="booking-settings__times">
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
