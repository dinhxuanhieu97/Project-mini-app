'use client';
import { BOOKING_STATUS_LABELS, type BookingSettings, type BookingStatus, type ManageBooking } from '@saas/schema';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BOOKING_FILTERS, DEFAULT_BOOKING_SETTINGS, WEEKDAYS, bookingActions, bookingTime, canReschedule, confirmQuestion, emptyBookings, rescheduledNotice, timing, type BookingFilter } from '../lib/bookings';
import { api } from '../../../lib/client';
import { confirmDiscard, confirmLeave } from '../../../lib/dirty';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { AddBooking } from './AddBooking';
import { RescheduleBooking } from './RescheduleBooking';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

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
    <div className="stack">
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
      await load();
    } catch (e) {
      await load();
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
        <div className="alert alert--ok" role="status">
          {notice}
        </div>
      )}
      <div className="tabs">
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

function Settings({ merchantId, canEdit, saved, onSaved }: { merchantId: string; canEdit: boolean; saved: BookingSettings | null; onSaved: (s: BookingSettings) => void }) {
  const initial = saved ?? DEFAULT_BOOKING_SETTINGS;
  const [staff, setStaff] = useState(() => rows(initial));
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const added = useRef(0);
  const unsaved = useFormUnsaved();
  const locked = !canEdit || busy;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (name: string) => String(f.get(name) ?? '');
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await api<{ settings: BookingSettings }>(`${BASE}/settings`, {
        method: 'PUT',
        merchantId,
        json: {
          enabled: f.has('enabled'),
          openDays: f.getAll('openDays').map(Number),
          openTime: value('openTime'),
          closeTime: value('closeTime'),
          stepMinutes: Number(value('stepMinutes')),
          leadMinutes: Number(value('leadMinutes')),
          maxDaysAhead: Number(value('maxDaysAhead')),
          capacity: Number(value('capacity') || initial.capacity),
          reminderMinutes: Number(value('reminderMinutes')),
          staff: staff.filter((s) => s.id || s.name.trim()).map(({ id, name, active }) => ({ ...(id ? { id } : {}), name, active })),
        },
      });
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

  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">
      <span>{label}</span>
      <input name={name} disabled={locked} required {...props} />
    </label>
  );
  const select = (name: string, label: string, value: number, options: [number, string][]) => (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={value} disabled={locked}>
        {(options.some(([v]) => v === value) ? options : [...options, [value, `${value} phút`] as [number, string]]).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const patch = (key: string, next: Partial<StaffRow>) => setStaff((list) => list.map((s) => (s.key === key ? { ...s, ...next } : s)));

  return (
    <form className="card stack" onSubmit={save} onChange={unsaved.onChange}>
      {!canEdit && <p className="muted">Chủ cửa hàng hoặc quản trị viên thay đổi cài đặt này.</p>}
      <label className="check">
        <input type="checkbox" name="enabled" defaultChecked={initial.enabled} disabled={locked} /> Nhận đặt lịch trong Mini App
      </label>
      <div className="field">
        <span>Ngày mở cửa</span>
        <div className="actions">
          {WEEKDAYS.map(([value, label]) => (
            <label key={value} className="check">
              <input type="checkbox" name="openDays" value={value} defaultChecked={initial.openDays.includes(value)} disabled={locked} /> {label}
            </label>
          ))}
        </div>
      </div>
      <div className="pair">
        {field('openTime', 'Giờ mở cửa', { type: 'time', defaultValue: initial.openTime })}
        {field('closeTime', 'Giờ đóng cửa', { type: 'time', defaultValue: initial.closeTime })}
      </div>
      {select('stepMinutes', 'Khoảng cách giữa các giờ hẹn', initial.stepMinutes, [
        [15, '15 phút'],
        [30, '30 phút'],
        [60, '60 phút'],
      ])}
      {select('leadMinutes', 'Khách phải đặt trước ít nhất', initial.leadMinutes, [
        [0, 'Không giới hạn'],
        [60, '1 giờ'],
        [180, '3 giờ'],
        [1440, '1 ngày'],
      ])}
      {field('maxDaysAhead', 'Cho đặt trước tối đa (ngày)', { type: 'number', min: 1, max: 60, defaultValue: initial.maxDaysAhead })}
      {select('reminderMinutes', 'Gửi email nhắc cửa hàng trước giờ hẹn', initial.reminderMinutes, [
        [0, 'Không nhắc'],
        [60, '1 giờ'],
        [120, '2 giờ'],
        [1440, '1 ngày'],
      ])}
      <p className="muted">Email nhắc và email báo lịch mới cần bật ở trang Thông báo. Chỉ lịch đã xác nhận mới được nhắc, kể cả lịch xác nhận trước khi bạn đổi cài đặt; lịch đã qua mốc nhắc thì không gửi bù.</p>
      <div className="field">
        <span>Nhân viên</span>
        {staff.map((s) => (
          <div key={s.key} className="staff-row">
            <input aria-label="Tên nhân viên" value={s.name} maxLength={60} required={!!s.id} disabled={locked} onChange={(e) => patch(s.key, { name: e.target.value })} />
            <label className="check">
              <input type="checkbox" checked={s.active} disabled={locked} onChange={(e) => patch(s.key, { active: e.target.checked })} /> Đang làm
            </label>
          </div>
        ))}
        {canEdit && (
          <div>
            <button type="button" className="btn btn--ghost" disabled={busy || staff.length >= 30} onClick={() => {
              unsaved.mark();
              setStaff((l) => [...l, { key: `new-${++added.current}`, name: '', active: true }]);
            }}>
              Thêm nhân viên
            </button>
          </div>
        )}
      </div>
      {staff.some((s) => s.active) ? (
        <p className="muted">Mỗi nhân viên đang làm nhận một khách tại một thời điểm.</p>
      ) : (
        field('capacity', 'Số khách phục vụ cùng lúc', { type: 'number', min: 1, max: 50, defaultValue: initial.capacity })
      )}
      <ErrorBox error={error} />
      {notice && <div className="alert alert--ok">{notice}</div>}
      {canEdit && (
        <div className="actions">
          <button type="submit" className="btn" disabled={busy}>
            Lưu cài đặt đặt lịch
          </button>
        </div>
      )}
    </form>
  );
}
