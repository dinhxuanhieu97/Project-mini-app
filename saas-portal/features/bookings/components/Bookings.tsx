'use client';
import { type BookingPage, type BookingSettings, type BookingStatus, type ManageBooking } from '@saas/schema';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { BOOKING_FILTERS, DEFAULT_BOOKING_SETTINGS, WEEKDAYS, canReschedule, confirmQuestion, dayGroup, emptyBookings, rescheduledNotice, type BookingFilter } from '../lib/bookings';
import { bookingSettingsErrors } from '../lib/settings-validation';
import { api, FEATURES_CHANGED } from '../../../lib/client';
import { BOOKING_SUMMARY_URL } from '../../alerts/components/NewOrders';
import { feedChanged } from '../../alerts/lib/alerts';
import { confirmDiscard, confirmLeave } from '../../../lib/dirty';
import type { ListState } from '../../../lib/pagination';
import { usePagedList } from '../../../lib/usePagedList';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { AddBooking } from './AddBooking';
import { RescheduleBooking } from './RescheduleBooking';
import { BookingRow } from './BookingRow';
import { Icon } from '../../../components/ui/IconButton';
import { FeatureOff, useShop } from '../../../components/layout/Shell';
import { Pagination } from '../../../components/ui/Pagination';
import { fieldName, SelectMenu } from '../../../components/ui/SelectMenu';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { Loading } from '../../../components/ui/Loading';
import { useSettled } from '../../../lib/useSettled';

const BASE = '/api/proxy/manage/bookings';
const REFRESH_MS = 30_000;

export function Bookings() {
  const { shop, features } = useShop();
  const t = useTranslations('bookings');
  const [view, setView] = useState<'list' | 'settings'>('list');
  const [turnOn, setTurnOn] = useState(false);
  const [settings, setSettings] = useState<BookingSettings | null>();
  const [error, setError] = useState<unknown>();
  const canEdit = features.bookings && shop.role !== 'STAFF';

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('muc') === 'cai-dat') setView('settings');
  }, []);

  const loadSettings = useCallback(() => {
    api<{ settings: BookingSettings | null }>(`${BASE}/settings`, { merchantId: shop.id }).then((d) => {
      setError(undefined);
      setSettings(d.settings);
    }, setError);
  }, [shop.id]);
  useEffect(() => loadSettings(), [loadSettings]);

  const openSettings = (enable = false) => {
    setTurnOn(enable);
    setView('settings');
  };

  return (
    <div className="stack stack--wide bookings-page">
      {view === 'list' ? (
        <List merchantId={shop.id} staff={settings?.staff ?? []} ready={settings !== undefined || error !== undefined} off={settings !== undefined && !settings?.enabled} canEdit={canEdit} settingsError={error} onRetrySettings={loadSettings} onSettings={openSettings} />
      ) : (
        <>
          <div className="head">
            <h1>{t('list.settings')}</h1>
            <button type="button" className="btn btn--plain" onClick={() => confirmLeave() && setView('list')}>
              <Icon icon="back" /> {t('list.back')}
            </button>
          </div>
          <FeatureOff name="bookings" />
          {error ? <LoadError error={error} onRetry={loadSettings} /> : null}
          {settings === undefined ? (
            !error && <p>{t('list.loadingSettings')}</p>
          ) : (
            <Settings merchantId={shop.id} canEdit={canEdit} saved={settings} turnOn={turnOn} onSaved={setSettings} />
          )}
        </>
      )}
    </div>
  );
}

const PAST: BookingFilter[] = BOOKING_FILTERS.filter((f) => f !== 'open' && f !== 'overdue');

interface ListProps {
  merchantId: string;
  staff: BookingSettings['staff'];
  /** Đã biết cài đặt: khung nhắc bật đặt lịch nằm trên hàng lọc, hiện sau thì đẩy hàng lọc xuống. */
  ready: boolean;
  /** Khách chưa tự đặt được trên Mini App. */
  off: boolean;
  canEdit: boolean;
  settingsError: unknown;
  onRetrySettings: () => void;
  onSettings: (enable?: boolean) => void;
}

function List({ merchantId, staff, ready, off, canEdit, settingsError, onRetrySettings, onSettings }: ListProps) {
  const { features } = useShop();
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<string>();
  const [moveDirty, setMoveDirty] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [asking, setAsking] = useState<{ id: string; next: BookingStatus }>();
  const [busy, setBusy] = useState(false);
  const t = useTranslations('bookings');
  const common = useTranslations('common');
  const format = useFormat();

  const fetchPage = useCallback(
    ({ filter, page, size }: ListState<BookingFilter>) => api<BookingPage>(`${BASE}?${new URLSearchParams({ filter, page: String(page), size: String(size) })}`, { merchantId }),
    [merchantId],
  );
  // Đang đổi giờ một lịch thì ngừng tự tải lại: lịch đó trượt sang trang khác là mất phần đang nhập.
  const list = usePagedList({ filters: BOOKING_FILTERS, fetchPage, refreshMs: moving ? 0 : REFRESH_MS });
  const { filter, data, error, setError, reload } = list;
  const items = data?.items;
  const overdue = data?.overdueCount ?? 0;
  const shown = useSettled(ready && (items !== undefined || error !== undefined));

  async function change(id: string, status: BookingStatus) {
    setAsking(undefined);
    setNotice(undefined);
    setBusy(true);
    setError(undefined);
    try {
      // Hỏi lại số đếm ở menu cả khi lỗi: lỗi thường do lịch đã bị người khác đổi (S348).
      await api(`${BASE}/${id}/status`, { method: 'PUT', json: { status }, merchantId }).finally(() => feedChanged(BOOKING_SUMMARY_URL));
      if (!features.bookings) window.dispatchEvent(new Event(FEATURES_CHANGED));
      await reload();
    } catch (e) {
      await reload();
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  /** Đổi mục hay trang: hỏi trước nếu đang đổi giờ dở. */
  function leave(go: () => void) {
    if (!confirmDiscard(moveDirty)) return;
    setMoving(undefined);
    setAsking(undefined);
    go();
  }

  const pick = (value: BookingFilter) => value !== filter && leave(() => list.change({ filter: value }));

  function onAdded(b: ManageBooking) {
    setAdding(false);
    setNotice(t('list.added', { code: b.code, at: format.bookingTime(b.startsAt) }));
    if (filter === 'open') void reload();
    else list.change({ filter: 'open' });
  }

  // Tải lại ngay: người dùng có thể đóng form vì vừa được báo lịch đã bị người khác đổi.
  function onMoveClosed() {
    setMoving(undefined);
    void reload();
  }

  function onMoved(b: ManageBooking) {
    setMoving(undefined);
    setNotice(rescheduledNotice(b, t, format));
    void reload();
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

  const past = PAST.includes(filter);
  const groups: { key: string; label: string; sub: string; items: ManageBooking[] }[] = [];
  for (const b of items ?? []) {
    const day = dayGroup(b.startsAt, t, format);
    if (groups.at(-1)?.key !== day.key) groups.push({ ...day, items: [] });
    groups.at(-1)!.items.push(b);
  }

  return (
    <>
      <div className="head">
        <h1>{t('title')}</h1>
        <div className="actions">
          <button type="button" className="btn btn--plain btn--square" aria-label={t('list.settings')} title={t('list.settings')} onClick={() => confirmDiscard(moveDirty) && onSettings()}>
            <Icon icon="settings" />
          </button>
          {features.bookings && !adding && (
            <button type="button" className="btn" onClick={startAdding}>
              <Icon icon="plus" /> {t('add.open')}
            </button>
          )}
        </div>
      </div>
      <FeatureOff name="bookings" />
      {settingsError ? <LoadError error={settingsError} onRetry={onRetrySettings} /> : null}
      {features.bookings && shown && off && (
        <div className="booking-off">
          <Icon icon="info" />
          <p>{t('list.off')}{!canEdit && ` ${t('list.offStaff')}`}</p>
          {canEdit && (
            <button type="button" className="btn btn--plain" onClick={() => confirmDiscard(moveDirty) && onSettings(true)}>
              {t('list.turnOn')}
            </button>
          )}
        </div>
      )}
      {features.bookings && adding && <AddBooking merchantId={merchantId} staff={staff} onAdded={onAdded} onCancel={() => setAdding(false)} />}
      {notice && <StatusNotice>{notice}</StatusNotice>}
      {shown && <div className="booking-seg list-top" ref={list.top} role="group" aria-label={t('list.kind')}>
        <button type="button" aria-pressed={filter === 'open'} onClick={() => pick('open')}>
          {t('list.upcoming')}
        </button>
        <button type="button" aria-pressed={filter === 'overdue'} onClick={() => pick('overdue')}>
          {t('list.overdue')}
          {overdue > 0 && <span className="booking-seg__count">{overdue}</span>}
        </button>
        <button type="button" aria-pressed={past} onClick={() => !past && pick('done')}>
          {t('list.past')}
        </button>
      </div>}
      {past && (
        <div className="booking-past">
          <SelectMenu label={t('list.pastKind')} hideLabel options={PAST.map((value) => ({ value, label: t(`filter.${value}`) }))} value={filter} onChange={(v) => pick(v as BookingFilter)} />
        </div>
      )}
      {error !== undefined && (
        <div className="booking-failed">
          <ErrorBox error={error} />
          <button type="button" className="btn btn--plain" onClick={() => void reload()}>
            {common('retry')}
          </button>
        </div>
      )}
      {!items || !shown ? (
        !error && (
          <Loading label={t('list.loading')} count={3} size="m" />
        )
      ) : !items.length ? (
        <div className="card booking-empty">
          <p className="muted">{emptyBookings(filter, t)}</p>
          {features.bookings && filter === 'open' && !adding && (
            <button type="button" className="btn" onClick={startAdding}>
              <Icon icon="plus" /> {t('add.open')}
            </button>
          )}
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="booking-day" aria-busy={list.stale}>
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
                        <span>{confirmQuestion(b, asking.next, t)}</span>
                        <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void change(b.id, asking.next)}>
                          {t(asking.next === 'no_show' ? 'action.no_show' : 'action.cancelled')}
                        </button>
                        <button type="button" className="btn btn--plain" onClick={() => setAsking(undefined)}>
                          {t('list.keep')}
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
      {data && (
        <Pagination page={data.page} size={data.size} total={data.total} noun="bookings" disabled={busy || list.stale} onPage={(n) => leave(() => list.goTo(n))} onSize={(size) => leave(() => list.change({ size }))} />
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
  const t = useTranslations('bookings.form');
  return (
    <fieldset className="booking-time" disabled={disabled}>
      <legend>{label}</legend>
      <div className="booking-time__parts">
        <SelectMenu name={`${name}Hour`} label={t('hour')} hideLabel options={hourOptions} defaultValue={hour} disabled={disabled} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined} />
        <span className="booking-time__separator" aria-hidden="true">:</span>
        <SelectMenu name={`${name}Minute`} label={t('minute')} hideLabel options={minuteOptions} defaultValue={minute} disabled={disabled} aria-invalid={!!error} aria-describedby={error ? `${name}-error` : undefined} />
      </div>
      {error && <p className="field-error" id={`${name}-error`} role="alert">{error}</p>}
    </fieldset>
  );
}

function Settings({ merchantId, canEdit, saved, turnOn, onSaved }: { merchantId: string; canEdit: boolean; saved: BookingSettings | null; turnOn: boolean; onSaved: (s: BookingSettings) => void }) {
  const ex = useTranslations('common.example');
  const initial = saved ?? DEFAULT_BOOKING_SETTINGS;
  const [staff, setStaff] = useState(() => rows(initial));
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const added = useRef(0);
  const unsaved = useFormUnsaved();
  const { features } = useShop();
  const locked = !canEdit || busy;
  const t = useTranslations('bookings');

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
    const errors = bookingSettingsErrors(values(formRef.current), t);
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
    const errors = bookingSettingsErrors(json, t);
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
      setNotice(t('form.saved'));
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
        <input type="number" name={name} placeholder={ex('number', { n: name === 'capacity' ? 3 : 30 })} disabled={locked} required min={1} max={max} defaultValue={value} {...fieldProps(name)} />
        <span>{unit}</span>
      </span>
      {fieldError(name)}
    </label>
  );
  const select = (name: string, label: string, value: number, options: [number, string][]) => (
    <SelectMenu name={name} label={label} defaultValue={String(value)} disabled={locked} {...fieldProps(name)}
      options={(options.some(([v]) => v === value) ? options : [...options, [value, t('form.minutes', { n: value })] as [number, string]]).map(([v, text]) => ({ value: String(v), label: text }))}>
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
      {!canEdit && features.bookings && <p className="muted">{t('form.readonly')}</p>}
      <section className="booking-settings__section" aria-labelledby="booking-hours-heading">
        <div className="booking-settings__heading">
          <h2 id="booking-hours-heading">{t('form.hoursTitle')}</h2>
          <label className="check booking-settings__enabled">
            <input type="checkbox" name="enabled" defaultChecked={initial.enabled || turnOn} disabled={locked} /> {t('form.enabled')}
          </label>
          {turnOn && !saved?.enabled && <p className="booking-settings__hint">{t('form.enabledHint')}</p>}
        </div>
        <fieldset className="booking-settings__days" disabled={locked}>
          <legend>{t('form.openDays')}</legend>
          <div className="booking-settings__week">
            {WEEKDAYS.map((value) => (
              <label key={value} className="booking-settings__day">
                <input className="sr-only" type="checkbox" name="openDays" value={value} aria-label={t(`weekdayLong.d${value}`)} defaultChecked={initial.openDays.includes(value)} {...fieldProps('openDays')} />
                <span aria-hidden="true">{t(`weekdayShort.d${value}`)}</span>
              </label>
            ))}
          </div>
          {fieldError('openDays')}
        </fieldset>
        <div className="booking-settings__times">
          <BookingTimeFields name="openTime" label={t('form.openTime')} initial={initial.openTime} disabled={locked} error={fieldErrors.openTime} />
          <BookingTimeFields name="closeTime" label={t('form.closeTime')} initial={initial.closeTime} disabled={locked} error={fieldErrors.closeTime} />
        </div>
      </section>
      <section className="booking-settings__section" aria-labelledby="booking-rules-heading">
        <h2 id="booking-rules-heading">{t('form.rulesTitle')}</h2>
        <div className="booking-settings__grid">
          {select('stepMinutes', t('form.step'), initial.stepMinutes, [15, 30, 60].map((n): [number, string] => [n, t('form.minutes', { n })]))}
          {select('leadMinutes', t('form.lead'), initial.leadMinutes, [[0, t('form.noLimit')], [60, t('form.hours', { n: 1 })], [180, t('form.hours', { n: 3 })], [1440, t('form.dayCount', { n: 1 })]])}
          {quantity('maxDaysAhead', t('form.maxDays'), t('form.days'), initial.maxDaysAhead, 60)}
          {select('reminderMinutes', t('form.reminder'), initial.reminderMinutes, [[0, t('form.noReminder')], [60, t('form.hours', { n: 1 })], [120, t('form.hours', { n: 2 })], [1440, t('form.dayCount', { n: 1 })]])}
        </div>
        <p className="booking-settings__hint">{t('form.reminderHelp')}</p>
      </section>
      <section className="booking-settings__section" aria-labelledby="booking-staff-heading">
        <div className="booking-settings__heading">
          <h2 id="booking-staff-heading">{t('form.staffTitle')}</h2>
          {canEdit && (
            <button type="button" className="btn btn--ghost" disabled={busy || staff.length >= 30} onClick={() => {
              unsaved.mark();
              setStaff((l) => [...l, { key: `new-${++added.current}`, name: '', active: true }]);
            }}>
              {t('form.addStaff')}
            </button>
          )}
        </div>
        {staff.map((s) => (
          <div key={s.key} className="staff-row">
            <label className="field">
              <span>{t('form.staffName')}</span>
              <input name={`staff.${submittedStaff.findIndex(item => item.key === s.key)}.name`} value={s.name} placeholder={ex('personName')} maxLength={60} required={!!s.id} disabled={locked} onChange={(e) => patch(s.key, { name: e.target.value })} {...fieldProps(`staff.${submittedStaff.findIndex(item => item.key === s.key)}.name`)} />
              {fieldError(`staff.${submittedStaff.findIndex(item => item.key === s.key)}.name`)}
            </label>
            <label className="check">
              <input type="checkbox" checked={s.active} disabled={locked} onChange={(e) => patch(s.key, { active: e.target.checked })} /> {t('form.active')}
            </label>
          </div>
        ))}
        {staff.some((s) => s.active) ? (
          <p className="booking-settings__hint">{t('form.oneEach')}</p>
        ) : (
          <div className="booking-settings__grid">
            {quantity('capacity', t('form.capacity'), t('form.guests'), initial.capacity, 50)}
          </div>
        )}
      </section>
      <ErrorBox error={error} />
      <StatusNotice onDismiss={() => setNotice(undefined)}>{notice}</StatusNotice>
      {busy && <p role="status">{t('form.savingStatus')}</p>}
      {canEdit && (
        <div className="booking-settings__footer">
          <button type="submit" className="btn" disabled={busy}>
            {t(busy ? 'form.saving' : 'form.save')}
          </button>
        </div>
      )}
    </form>
  );
}
