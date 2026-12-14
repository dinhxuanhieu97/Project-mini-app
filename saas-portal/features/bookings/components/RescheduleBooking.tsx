'use client';
import { type BookingSettings, type ManageBooking } from '@saas/schema';
import { useEffect, useState, type FormEvent } from 'react';
import { checkReschedule, shopDateRange, vnParts } from '../lib/bookings';
import { api } from '../../../lib/client';
import { useFormUnsaved } from '../../../lib/useUnsaved';
import { ErrorBox } from '../../../components/ui/ui';
import { SelectMenu } from '../../../components/ui/SelectMenu';

export function RescheduleBooking({
  merchantId,
  booking,
  staff,
  onDone,
  onCancel,
  onDirtyChange,
}: {
  merchantId: string;
  booking: ManageBooking;
  staff: BookingSettings['staff'];
  onDone: (b: ManageBooking) => void;
  onCancel: () => void;
  /** Danh sách cần biết để hỏi trước khi đóng biểu mẫu đang sửa dở. */
  onDirtyChange: (dirty: boolean) => void;
}) {
  // Giữ giờ và nhân viên lúc mở form: danh sách tự tải lại, nhưng đổi đè lên thay đổi của người khác phải bị từ chối.
  const [previous] = useState({ startsAt: booking.startsAt, staffId: booking.staffId });
  const [range] = useState(() => shopDateRange(new Date()));
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const now = vnParts(previous.startsAt);
  const active = staff.filter((s) => s.active);
  const unsaved = useFormUnsaved();
  useEffect(() => {
    onDirtyChange(unsaved.dirty);
    return () => onDirtyChange(false);
  }, [unsaved.dirty, onDirtyChange]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (name: string) => String(f.get(name) ?? '');
    const checked = checkReschedule({ date: value('date'), time: value('time'), staffId: value('staffId') }, previous);
    if ('error' in checked) return setError(new Error(checked.error));
    setBusy(true);
    setError(undefined);
    try {
      onDone(await api<ManageBooking>(`/api/proxy/manage/bookings/${booking.id}/time`, { method: 'PUT', json: checked.body, merchantId }));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit} onChange={unsaved.onChange}>
      <div className="pair">
        <label className="field">
          <span>Ngày mới</span>
          <input type="date" name="date" required defaultValue={now.date} min={range.min} max={range.max} disabled={busy} />
        </label>
        <label className="field">
          <span>Giờ mới</span>
          <input type="time" name="time" required defaultValue={now.time} disabled={busy} />
        </label>
      </div>
      {active.length > 0 && (
        <SelectMenu name="staffId" label="Nhân viên" defaultValue="" disabled={busy}
          options={[{ value: '', label: 'Giữ người cũ nếu rảnh' }, ...active.map((s) => ({ value: s.id, label: s.name }))]} />
      )}
      <ErrorBox error={error} />
      <div className="actions">
        <button type="submit" className="btn" disabled={busy}>
          Lưu giờ mới
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onCancel}>
          Giữ nguyên
        </button>
      </div>
    </form>
  );
}
