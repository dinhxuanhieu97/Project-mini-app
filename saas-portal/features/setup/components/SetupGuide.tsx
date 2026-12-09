'use client';
import type { SetupStatus } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/client';
import { nextStep, setupProgress, setupSteps, type SetupStep } from '../lib/setup';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

type Props = {
  /** Đổi giá trị này (vừa xuất bản) thì đọc lại tình trạng. */
  version: number;
  onPublish: () => void;
  unsaved: boolean;
  busy: boolean;
};

export function SetupGuide({ version, onPublish, unsaved, busy }: Props) {
  const { shop, canEdit } = useShop();
  const [status, setStatus] = useState<SetupStatus>();
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  /** undefined = chưa bấm gì, mở bước tiếp theo. */
  const [open, setOpen] = useState<SetupStep['id'] | null>();

  useEffect(() => {
    if (!canEdit) return;
    setStatus(undefined);
    // Lỗi ở khung phụ này không che trang Tổng quan.
    api<SetupStatus>('/api/proxy/manage/setup', { merchantId: shop.id }).then(setStatus, () => undefined);
  }, [shop.id, canEdit, version]);

  async function hide(hidden: boolean) {
    setSaving(true);
    setError(undefined);
    try {
      const result = await api<{ hidden: boolean }>('/api/proxy/manage/setup', { method: 'PUT', json: { hidden }, merchantId: shop.id });
      setStatus((s) => s ? { ...s, hidden: result.hidden } : s);
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  }

  if (!canEdit || !status) return null;
  if (status.hidden) {
    return (
      <div className="alert" role="status">
        Đang ẩn các bước bắt đầu.{' '}
        <button type="button" className="btn btn--link" onClick={() => void hide(false)} disabled={saving}>
          Hiện lại
        </button>
        <ErrorBox error={error} />
      </div>
    );
  }

  const steps = setupSteps(status, shop.role === 'OWNER');
  const { done, total, all } = setupProgress(steps);
  const next = nextStep(steps);
  const current = open === undefined ? next : open;

  return (
    <section className="setup" aria-labelledby="setup-title">
      <div className="setup__head">
        <h2 id="setup-title">Các bước bắt đầu</h2>
        <span>
          {done} / {total} bước cần thiết
        </span>
        <button type="button" className="setup__close" aria-label="Ẩn các bước bắt đầu" onClick={() => void hide(true)} disabled={saving}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <ErrorBox error={error} />
      <div className={all ? 'setup__bar setup__bar--all' : 'setup__bar'} role="progressbar" aria-label="Tiến độ các bước cần thiết" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <i style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
      </div>
      {all && <p className="setup__all">Xong các bước cần thiết. Bạn có thể cài thêm các mục không bắt buộc bên dưới.</p>}
      <ul>
          {steps.map((s) => {
            const expanded = current === s.id;
            return (
              <li key={s.id} className={s.done ? 'setup__step setup__step--done' : 'setup__step'}>
                <button type="button" className="setup__toggle" aria-expanded={expanded} aria-controls={`setup-${s.id}`} onClick={() => setOpen(expanded ? null : s.id)}>
                  <i className="setup__tick" aria-hidden="true">
                    {s.done && (
                      <svg viewBox="0 0 24 24">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    )}
                  </i>
                  <span>
                    {s.title}
                    {s.optional && !s.done && <small> · Không bắt buộc</small>}
                    <span className="sr-only">{s.done ? ' (đã xong)' : ' (chưa xong)'}</span>
                  </span>
                  <svg className="setup__chevron" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {expanded && (
                  <div id={`setup-${s.id}`} className="setup__body">
                    <p>{s.why}</p>
                    {!s.done && s.action && ('publish' in s.action ? (
                      unsaved ? (
                        <p>Lưu thay đổi ở “Giao diện cơ bản” trước rồi xuất bản.</p>
                      ) : (
                        <button type="button" className={s.id === next ? 'btn' : 'btn btn--ghost'} onClick={onPublish} disabled={busy}>
                          {s.action.label}
                        </button>
                      )
                    ) : (
                      <Link className={s.id === next ? 'btn' : 'btn btn--ghost'} href={s.action.href}>
                        {s.action.label}
                      </Link>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
      </ul>
    </section>
  );
}
