'use client';
import type { SampleImagesResult, SampleImagesStatus } from '@saas/schema';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, StatusNotice } from '../../../components/ui/ui';

const URL = '/api/proxy/manage/sample-images';

/** Chỉ hiện khi cửa hàng còn ảnh mẫu cũ (hoặc vừa cập nhật xong). */
export function SampleImages({ onUpdated }: { onUpdated: () => void }) {
  const { shop, canEdit } = useShop();
  const t = useTranslations('templates.images');
  const [outdated, setOutdated] = useState(0);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    // Không đọc được thì ẩn thẻ; trang Tổng quan vẫn dùng bình thường.
    api<SampleImagesStatus>(URL, { merchantId: shop.id }).then((s) => setOutdated(s.outdated)).catch(() => undefined);
  }, [shop.id]);

  async function update() {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<SampleImagesResult>(URL, { method: 'POST', merchantId: shop.id });
      setDone(r.updated);
      setOutdated(0);
      onUpdated();
    } catch (e) {
      setAsking(false);
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <StatusNotice>
        {t('done', { n: done })}
      </StatusNotice>
    );
  }
  if (!outdated) return null;
  return (
    <section className="card">
      <h2>{t('title')}</h2>
      <p className="muted">{t('help', { n: outdated })}</p>
      <ErrorBox error={error} />
      {!canEdit ? (
        <p className="muted">{t('managerOnly')}</p>
      ) : asking ? (
        // Xác nhận ngay trên thẻ, không dùng window.confirm (có trình duyệt nhúng tự trả lời "Hủy").
        <div role="group" aria-labelledby="sample-confirm">
          <p id="sample-confirm">
            {t('ask', { n: outdated })}
          </p>
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)} disabled={busy} autoFocus>
              {t('keep')}
            </button>
            <button type="button" className="btn" onClick={update} disabled={busy}>
              {t(busy ? 'replacing' : 'replace')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn" onClick={() => setAsking(true)}>
          {t('update')}
        </button>
      )}
    </section>
  );
}
