'use client';
/**
 * Thư viện ảnh của shop (S27, S101): một hộp dùng chung cho mọi chỗ chọn ảnh trên Portal
 * (logo cửa hàng, ảnh nội dung, thư viện ảnh sản phẩm, ảnh trong khối của Builder).
 * Gọi GET/POST/DELETE /v1/manage/media qua `api()` để luôn gửi kèm x-merchant-id.
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { InDialog } from './ui';
import { useTranslations } from 'use-intl';
import { ApiFail, api } from '../../lib/client';
import { addToGallery, type PickedImage } from '../../lib/media-pick';
import { Icon, IconButton } from './IconButton';
import { useShop } from '../layout/Shell';

export interface MediaItem extends PickedImage {
  contentType: string;
  size: number;
  createdAt: string;
}

const URL = '/api/proxy/manage/media';
const ACCEPT = 'image/jpeg,image/png,image/webp';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const message = (e: unknown, fallback: string) => (e instanceof ApiFail ? e.message : fallback);

export function MediaLibraryDialog({
  selected = [],
  onPick,
  onClose,
  onDeleted,
}: {
  /** URL các ảnh đang được chọn, để đánh dấu trong lưới. */
  selected?: string[];
  onPick: (item: MediaItem) => void;
  onClose: () => void;
  onDeleted?: (item: MediaItem) => void;
}) {
  const t = useTranslations('common');
  const { shop } = useShop();
  const merchantId = shop.id;
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems((await api<{ items: MediaItem[] }>(URL, { merchantId })).items);
    } catch (e) {
      setError(message(e, t('media.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [merchantId, t]);

  useEffect(() => {
    void load();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [load, onClose]);

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of files) await api(URL, { method: 'POST', file, merchantId });
    } catch (err) {
      setError(message(err, t('media.uploadFailed')));
    } finally {
      setUploading(false);
      await load();
    }
  }

  async function handleDelete(m: MediaItem) {
    setConfirm(null);
    setError(null);
    try {
      await api(`${URL}/${m.id}`, { method: 'DELETE', merchantId });
    } catch (e) {
      // 404: ảnh đã bị xóa ở nơi khác, coi như xong. 409 MEDIA_IN_USE: giữ ảnh và nói đang dùng ở đâu.
      if (!(e instanceof ApiFail && e.status === 404)) {
        setError(message(e, t('media.deleteFailed')));
        return;
      }
    }
    onDeleted?.(m);
    setItems((prev) => prev.filter((x) => x.id !== m.id));
  }

  return (
    <InDialog.Provider value>
      <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="media-library-title">
          <div className="modal__head">
            <h2 id="media-library-title" className="modal__title">
              {t('media.title')}
            </h2>
            <IconButton icon="close" tip={t('close')} aria-label={t('media.close')} onClick={onClose} />
          </div>

          <div className="modal__toolbar">
            <label className="btn" aria-disabled={uploading || undefined}>
              {uploading ? t('media.uploading') : t('media.upload')}
              <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden disabled={uploading} onChange={handleUpload} />
            </label>
            <button type="button" className="btn btn--ghost btn--icon" onClick={() => void load()} disabled={loading}>
              <Icon icon="reload" />
              {t('media.reload')}
            </button>
          </div>
          <small className="muted">{t('media.hint')}</small>

          {error && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="modal__center" role="status">
              {t('media.loading')}
            </div>
          ) : items.length === 0 ? (
            !error && <div className="modal__center">{t('media.empty')}</div>
          ) : (
            <div className="image-picker__grid">
              {items.map((m) => {
                const on = selected.includes(m.url);
                return (
                  <div key={m.id} className={['image-picker__item', on && 'image-picker__item--selected'].filter(Boolean).join(' ')}>
                    <button
                      type="button"
                      className="image-picker__choose"
                      aria-pressed={on}
                      aria-label={t('media.choose', { size: formatSize(m.size) })}
                      title={`${m.contentType} · ${formatSize(m.size)}`}
                      onClick={() => onPick(m)}
                    >
                      <img src={m.url} alt="" loading="lazy" />
                    </button>
                    {confirm === m.id ? (
                      <div className="image-picker__confirm">
                        <button type="button" className="btn btn--danger" onClick={() => void handleDelete(m)}>
                          {t('media.delete')}
                        </button>
                        <button type="button" className="btn btn--ghost" onClick={() => setConfirm(null)}>
                          {t('media.keep')}
                        </button>
                      </div>
                    ) : (
                      <span className="image-picker__delete">
                        <IconButton icon="trash" tip={t('media.delete')} aria-label={t('media.deleteLabel', { size: formatSize(m.size) })} onClick={() => setConfirm(m.id)} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </InDialog.Provider>
  );
}

/** Một ảnh: xem trước + Chọn / Đổi / Bỏ ảnh. */
export function ImagePicker({
  label,
  url,
  hint,
  onPick,
}: {
  label: string;
  url?: string | null;
  hint?: string;
  onPick: (item: MediaItem | undefined) => void;
}) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className="field">
      <span>{label}</span>
      <div className="image-picker">
        {url ? (
          <div className="image-picker__preview">
            <img src={url} alt={t('media.current', { label })} />
            <button type="button" className="btn btn--ghost" onClick={() => onPick(undefined)}>
              {t('media.clear')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setOpen(true)}>
              {t('media.change')}
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn--ghost" onClick={() => setOpen(true)}>
            {t('media.pick')}
          </button>
        )}
      </div>
      {hint && <small className="muted">{hint}</small>}
      {open && (
        <MediaLibraryDialog
          selected={url ? [url] : []}
          onClose={close}
          onPick={(m) => {
            onPick(m);
            setOpen(false);
          }}
          onDeleted={(m) => m.url === url && onPick(undefined)}
        />
      )}
    </div>
  );
}

/** Nhiều ảnh (thư viện ảnh sản phẩm): mỗi lần chọn thêm một ảnh, hộp vẫn mở để chọn tiếp. */
export function GalleryPicker({
  label,
  items,
  max,
  onChange,
}: {
  label: string;
  items: PickedImage[];
  max: number;
  onChange: (next: PickedImage[]) => void;
}) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div className="field">
      <span>
        {label} ({items.length}/{max})
      </span>
      <div className="image-row">
        {items.map((g, i) => (
          <div key={g.id} className="thumb">
            <img src={g.url} alt={`${label} ${i + 1}`} />
            <button type="button" className="btn btn--link" aria-label={t('media.removeNth', { label: label.toLowerCase(), n: i + 1 })} onClick={() => onChange(items.filter((x) => x.id !== g.id))}>
              {t('media.remove')}
            </button>
          </div>
        ))}
        {items.length < max && (
          <button type="button" className="btn btn--ghost" onClick={() => setOpen(true)}>
            {t('media.add')}
          </button>
        )}
      </div>
      {open && (
        <MediaLibraryDialog
          selected={items.map((g) => g.url)}
          onClose={close}
          onPick={(m) => {
            const next = addToGallery(items, { id: m.id, url: m.url }, max);
            if (next !== items) onChange(next);
            if (next.length >= max) setOpen(false);
          }}
          onDeleted={(m) => onChange(items.filter((x) => x.id !== m.id))}
        />
      )}
    </div>
  );
}
