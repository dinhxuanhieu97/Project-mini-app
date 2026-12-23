'use client';
import { useState } from 'react';
import type { StatusView } from '../lib/status';

const VIEWS: { value: StatusView; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'published', label: 'Đang bán' },
  { value: 'draft', label: 'Bản nháp' },
  { value: 'trash', label: 'Thùng rác' },
];

export const EMPTY_VIEW: Record<Exclude<StatusView, 'all'>, string> = {
  published: 'Chưa có sản phẩm đang bán. Gạt công tắc ở một bản nháp để khách thấy.',
  draft: 'Không có bản nháp. Sản phẩm tắt bán sẽ nằm ở đây, chỉ cửa hàng thấy.',
  trash: 'Thùng rác trống. Sản phẩm bạn xóa sẽ nằm ở đây và khôi phục được.',
};

export function StatusTabs({ view, counts, onChange }: { view: StatusView; counts: Record<StatusView, number>; onChange: (view: StatusView) => void }) {
  return (
    <div className="tabs" role="group" aria-label="Lọc theo trạng thái">
      {VIEWS.map((v) => (
        <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => onChange(v.value)}>
          {v.label} ({counts[v.value]})
        </button>
      ))}
    </div>
  );
}

/** Công tắc bán / bản nháp ngay trên dòng sản phẩm. Người chỉ xem thì thấy chữ. */
export function StatusSwitch({ title, on, canEdit, disabled, onChange }: { title: string; on: boolean; canEdit: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="sell">
      <span className={on ? 'badge badge--done' : 'badge'}>{on ? 'Đang bán' : 'Bản nháp'}</span>
      {canEdit && <button type="button" role="switch" className="switch" aria-checked={on} aria-label={`Bán ${title}`} disabled={disabled} onClick={() => onChange(!on)} />}
    </div>
  );
}

/** Trạng thái trong form sản phẩm; có tác dụng khi bấm Lưu. */
export function StatusField({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="switch-row form-cols__full">
      <div className="switch-row__text">
        <strong id="sell-title">{on ? 'Đang bán' : 'Bản nháp'}</strong>
        <p className="muted" id="sell-desc">
          {on ? 'Lưu xong là khách thấy và đặt được.' : 'Chỉ cửa hàng thấy. Bật lên khi muốn bán.'}
        </p>
      </div>
      <button type="button" role="switch" className="switch" aria-checked={on} aria-label="Bán sản phẩm này" aria-describedby="sell-desc" onClick={() => onChange(!on)} />
    </div>
  );
}

interface Trashed {
  id: string;
  title: string;
  imageUrl: string | null;
  trashedAt?: string | null;
}

export function ProductTrash<T extends Trashed>({ items, canEdit, busy, onRestore, onDelete }: { items: T[]; canEdit: boolean; busy: boolean; onRestore: (item: T) => void; onDelete: (item: T) => void }) {
  const [confirmId, setConfirmId] = useState<string>();
  if (!items.length) return <div className="card muted">{EMPTY_VIEW.trash}</div>;
  return (
    <ul className="list list--cols">
      {items.map((it) => (
        <li key={it.id} className="card row">
          {it.imageUrl ? <img src={it.imageUrl} alt="" /> : <div className="row__noimg" />}
          <div className="row__body">
            <strong>{it.title}</strong>
            <small className="muted">
              {confirmId === it.id ? 'Xóa hẳn thì không lấy lại được.' : it.trashedAt && `Xóa ngày ${new Date(it.trashedAt).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`}
            </small>
          </div>
          {canEdit &&
            (confirmId === it.id ? (
              <div className="actions" key="confirm">
                <button type="button" className="btn btn--danger" disabled={busy} onClick={() => onDelete(it)}>
                  Xác nhận xóa hẳn
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setConfirmId(undefined)}>
                  Giữ lại
                </button>
              </div>
            ) : (
              <div className="actions" key="idle">
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => onRestore(it)} aria-label={`Khôi phục ${it.title}`}>
                  Khôi phục
                </button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={() => setConfirmId(it.id)} aria-label={`Xóa hẳn ${it.title}`}>
                  Xóa hẳn
                </button>
              </div>
            ))}
        </li>
      ))}
    </ul>
  );
}
