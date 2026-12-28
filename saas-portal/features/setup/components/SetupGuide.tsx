'use client';
import type { SetupStatus } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { nextStep, setupProgress, setupSteps, type SetupStep } from '../lib/setup';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

/** Tình trạng các bước bắt đầu. Lỗi ở khung phụ này không che trang Tổng quan nên trả undefined. */
export const readSetup = (merchantId: string) => api<SetupStatus>('/api/proxy/manage/setup', { merchantId }).catch(() => undefined);

type Props = {
  /** Trang đọc sẵn cùng dữ liệu của mình, để khung này không hiện sau rồi đẩy phần dưới xuống. */
  initial: SetupStatus | undefined;
  /** Đổi giá trị này (vừa xuất bản) thì đọc lại tình trạng. */
  version: number;
  onPublish: () => void;
  unsaved: boolean;
  busy: boolean;
};

export function SetupGuide({ initial, version, onPublish, unsaved, busy }: Props) {
  const t = useTranslations('setup');
  const { shop, canEdit, features } = useShop();
  const [status, setStatus] = useState(initial);
  const read = useRef(version);
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  /** undefined = chưa bấm gì, mở bước tiếp theo. */
  const [open, setOpen] = useState<SetupStep['id'] | null>();

  useEffect(() => {
    if (!canEdit || read.current === version) return;
    read.current = version;
    // Giữ khung cũ tới khi có tình trạng mới; đọc lỗi thì vẫn giữ.
    void readSetup(shop.id).then((s) => s && setStatus(s));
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
        {t('hidden')}{' '}
        <button type="button" className="btn btn--link" onClick={() => void hide(false)} disabled={saving}>
          {t('show')}
        </button>
        <ErrorBox error={error} />
      </div>
    );
  }

  // Đặt lịch bị tắt mà chưa bật thì không có cách nào xong bước này: bỏ khỏi danh sách (S557).
  const steps = setupSteps(status, shop.role === 'OWNER', t).filter((s) => s.id !== 'booking' || s.done || features.bookings);
  const { done, total, all } = setupProgress(steps);
  const next = nextStep(steps);
  const current = open === undefined ? next : open;

  return (
    <section className="setup" aria-labelledby="setup-title">
      <div className="setup__head">
        <h2 id="setup-title">{t('title')}</h2>
        <span>
          {t('progress', { done, total })}
        </span>
        <button type="button" className="setup__close" aria-label={t('hide')} onClick={() => void hide(true)} disabled={saving}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <ErrorBox error={error} />
      <div className={all ? 'setup__bar setup__bar--all' : 'setup__bar'} role="progressbar" aria-label={t('bar')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <i style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
      </div>
      {all && <p className="setup__all">{t('all')}</p>}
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
                    {s.optional && !s.done && <small> · {t('optional')}</small>}
                    <span className="sr-only">{` (${t(s.done ? 'done' : 'notDone')})`}</span>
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
                        <p>{t('saveFirst')}</p>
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
