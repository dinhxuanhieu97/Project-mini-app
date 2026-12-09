'use client';
import { vnDate, type BookingSettings, type ManageBooking } from '@saas/schema';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { checkShopBooking, refFor, shopDateRange, type ShopBookingRef } from '../lib/bookings';
import { api } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { ErrorBox } from '../../../components/ui/ui';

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
  const ref = useRef<ShopBookingRef>(undefined);
  const [range] = useState(() => shopDateRange(new Date()));
  const unsaved = useFormUnsaved();

  useEffect(() => {
    api<Service[]>('/api/proxy/manage/content/service', { merchantId }).then((list) => setServices(list.filter((s) => s.visible)), setError);
  }, [merchantId]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (name: string) => String(f.get(name) ?? '');
    const fields = { serviceId: value('serviceId'), date: value('date'), time: value('time'), staffId: value('staffId'), name: value('name'), phone: value('phone'), note: value('note') };
    ref.current = refFor(ref.current, fields, () => crypto.randomUUID());
    const checked = checkShopBooking(fields, ref.current.clientRef);
    if ('error' in checked) return setError(new Error(checked.error));
    setBusy(true);
    setError(undefined);
    try {
      onAdded(await api<ManageBooking>('/api/proxy/manage/bookings', { method: 'POST', json: checked.body, merchantId }));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const active = staff.filter((s) => s.active);

  return (
    <form className="card stack" onSubmit={submit} onChange={unsaved.onChange}>
      <strong>Thêm lịch cho khách</strong>
      <p className="muted">Dùng khi khách gọi điện hoặc đến trực tiếp. Lịch được xác nhận ngay và giữ chỗ, khách đặt online sẽ không chọn trùng được.</p>
      {services && !services.length && <div className="alert">Chưa có dịch vụ đang hiển thị. Thêm ở mục “Dịch vụ” trước.</div>}
      <label className="field">
        <span>Dịch vụ</span>
        <select name="serviceId" required defaultValue="" disabled={busy}>
          <option value="" disabled>
            {services ? 'Chọn dịch vụ' : 'Đang tải dịch vụ…'}
          </option>
          {services?.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title} · {s.data.durationMin ?? 60} phút
            </option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label className="field">
          <span>Ngày</span>
          <input type="date" name="date" required defaultValue={vnDate(new Date())} min={range.min} max={range.max} disabled={busy} />
        </label>
        <label className="field">
          <span>Giờ hẹn</span>
          <input type="time" name="time" required disabled={busy} />
        </label>
      </div>
      {active.length > 0 && (
        <label className="field">
          <span>Nhân viên</span>
          <select name="staffId" defaultValue="" disabled={busy}>
            <option value="">Ai rảnh cũng được</option>
            {active.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="pair">
        <label className="field">
          <span>Tên khách</span>
          <input name="name" required maxLength={80} autoComplete="off" disabled={busy} />
        </label>
        <label className="field">
          <span>Số điện thoại (không bắt buộc)</span>
          <input name="phone" type="tel" maxLength={20} autoComplete="off" disabled={busy} />
        </label>
      </div>
      <label className="field">
        <span>Ghi chú</span>
        <input name="note" maxLength={500} autoComplete="off" disabled={busy} />
      </label>
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" className="btn" disabled={busy || !services?.length}>
          Lưu lịch
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onCancel}>
          Đóng
        </button>
      </div>
    </form>
  );
}
