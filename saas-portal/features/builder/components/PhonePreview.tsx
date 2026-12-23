'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { isLocalUrl, previewLink, qrModel } from '../lib/qr';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { ScanPanel } from '../../../components/ui/ScanPanel';
import { useFormat } from '../../../lib/i18n/provider';

interface PreviewToken {
  token: string;
  expiresAt: string;
}

const QUIET_ZONE = 4;
const PNG_SCALE = 8;

export function PhonePreview({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
  const t = useTranslations('builder.phone');
  const format = useFormat();
  const [preview, setPreview] = useState<PreviewToken>();
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!preview) return;
    const remaining = new Date(preview.expiresAt).getTime() - Date.now();
    const timer = window.setTimeout(() => {
      setExpired(true);
      setFeedback('');
    }, Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [preview]);

  const link = preview ? previewLink(runtimeUrl, shop.id, preview.token) : '';
  const qr = useMemo(() => (link && !expired ? qrModel(link) : null), [link, expired]);

  if (!canEdit) return null;

  async function create() {
    setBusy(true);
    setError(undefined);
    setFeedback('');
    try {
      const next = await api<PreviewToken>(`/api/proxy/manage/apps/${shop.appId}/preview-token`, {
        method: 'POST',
        merchantId: shop.id,
      });
      setExpired(new Date(next.expiresAt).getTime() <= Date.now());
      setPreview(next);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setFeedback(t('copied'));
    } catch {
      setFeedback(t('copyFailed'));
    }
  }

  function downloadQr() {
    if (!qr) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = (qr.size + QUIET_ZONE * 2) * PNG_SCALE;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canvas');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.scale(PNG_SCALE, PNG_SCALE);
      context.translate(QUIET_ZONE, QUIET_ZONE);
      context.fillStyle = '#000';
      context.fill(new Path2D(qr.path));

      const download = document.createElement('a');
      download.href = canvas.toDataURL('image/png');
      download.download = 'ma-qr-xem-thu.png';
      download.click();
      setFeedback(t('downloaded'));
    } catch {
      setFeedback(t('downloadFailed'));
    }
  }

  const time = preview ? format.clock(preview.expiresAt) : '';
  return (
    <div className="overview-qr">
      <ErrorBox error={error} />
      {qr && preview ? (
        <>
          <ScanPanel
            url={link}
            label={t('qr')}
            openLabel={t('open')}
            touchNote={t('touchNote', { time })}
            note={t('note', { time })}
          />
          <div className="overview-qr__actions">
            <button type="button" className="btn btn--ghost" onClick={copyLink}>
              {t('copy')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={downloadQr}>
              {t('download')}
            </button>
          </div>
          {isLocalUrl(runtimeUrl) && <p className="muted">{t('local')}</p>}
        </>
      ) : (
        <>
          {expired && <p role="status">{t('expired')}</p>}
          <button type="button" className="btn" onClick={create} disabled={busy}>
            {t(busy ? 'creating' : expired ? 'createNew' : 'create')}
          </button>
        </>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </div>
  );
}
