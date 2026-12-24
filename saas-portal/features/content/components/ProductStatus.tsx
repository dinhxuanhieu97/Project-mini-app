'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import type { StatusView } from '../lib/status';

const VIEWS = [
  { value: 'all', label: 'all' },
  { value: 'published', label: 'publishedTab' },
  { value: 'draft', label: 'draftTab' },
  { value: 'trash', label: 'trashTab' },
] as const satisfies { value: StatusView; label: string }[];

export function StatusTabs({ view, counts, onChange }: { view: StatusView; counts: Record<StatusView, number>; onChange: (view: StatusView) => void }) {
  const t = useTranslations('content.status');
  return (
    <div className="tabs" role="group" aria-label={t('label')}>
      {VIEWS.map((v) => (
        <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => onChange(v.value)}>
          {t(v.label, { n: counts[v.value] })}
        </button>
      ))}
    </div>
  );
}

/** Công tắc bán / bản nháp ngay trên dòng sản phẩm. Người chỉ xem thì thấy chữ. */
export function StatusSwitch({ title, on, pending = false, canEdit, disabled, onChange }: { title: string; on: boolean; /** Hàng demo chờ xuất bản: đã có nhãn riêng, chưa phải đang bán. */ pending?: boolean; canEdit: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const t = useTranslations('content.status');
  return (
    <div className="sell">
      {!(pending && on) && <span className={on ? 'badge badge--done' : 'badge'}>{t(on ? 'published' : 'draft')}</span>}
      {canEdit && <button type="button" role="switch" className="switch" aria-checked={on} aria-label={t('sell', { name: title })} disabled={disabled} onClick={() => onChange(!on)} />}
    </div>
  );
}

/** Trạng thái trong form sản phẩm; có tác dụng khi bấm Lưu. */
export function StatusField({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const t = useTranslations('content.status');
  return (
    <div className="switch-row form-cols__full">
      <div className="switch-row__text">
        <strong id="sell-title">{t(on ? 'published' : 'draft')}</strong>
        <p className="muted" id="sell-desc">
          {t(on ? 'onHelp' : 'offHelp')}
        </p>
      </div>
      <button type="button" role="switch" className="switch" aria-checked={on} aria-label={t('sellThis')} aria-describedby="sell-desc" onClick={() => onChange(!on)} />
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
  const t = useTranslations('content.status');
  const { date } = useFormat();
  const [confirmId, setConfirmId] = useState<string>();
  if (!items.length) return <div className="card muted">{t('emptyTrash')}</div>;
  return (
    <ul className="list list--cols">
      {items.map((it) => (
        <li key={it.id} className="card row">
          {it.imageUrl ? <img src={it.imageUrl} alt="" /> : <div className="row__noimg" />}
          <div className="row__body">
            <strong>{it.title}</strong>
            <small className="muted">
              {confirmId === it.id ? t('forever') : it.trashedAt && t('trashedOn', { date: date(it.trashedAt) })}
            </small>
          </div>
          {canEdit &&
            (confirmId === it.id ? (
              <div className="actions" key="confirm">
                <button type="button" className="btn btn--danger" disabled={busy} onClick={() => onDelete(it)}>
                  {t('confirmPurge')}
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setConfirmId(undefined)}>
                  {t('keep')}
                </button>
              </div>
            ) : (
              <div className="actions" key="idle">
                <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => onRestore(it)} aria-label={t('restoreItem', { name: it.title })}>
                  {t('restore')}
                </button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={() => setConfirmId(it.id)} aria-label={t('purgeItem', { name: it.title })}>
                  {t('purge')}
                </button>
              </div>
            ))}
        </li>
      ))}
    </ul>
  );
}
