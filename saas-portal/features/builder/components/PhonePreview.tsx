'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../lib/client';
import { isLocalUrl, previewLink, qrModel } from '../lib/qr';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

interface PreviewToken {
  token: string;
  expiresAt: string;
}

const QUIET_ZONE = 4;
const PNG_SCALE = 8;

export function PhonePreview({ runtimeUrl }: { runtimeUrl: string }) {
  const { shop, canEdit } = useShop();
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
      setFeedback('Đã sao chép link xem thử.');
    } catch {
      setFeedback('Không sao chép được. Bạn có thể mở bản xem thử rồi sao chép địa chỉ trên trình duyệt.');
    }
  }

  function downloadQr() {
    if (!qr) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = (qr.size + QUIET_ZONE * 2) * PNG_SCALE;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Không tạo được ảnh QR.');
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
      setFeedback('Đã gửi ảnh QR đến mục tải xuống.');
    } catch {
      setFeedback('Không tải được ảnh QR. Hãy thử lại hoặc sao chép link xem thử.');
    }
  }

  return (
    <div className="overview-qr">
      <ErrorBox error={error} />
      {qr && preview ? (
        <>
          <p><strong>Mã xem thử (mở bằng camera, xem trên trình duyệt)</strong></p>
          <svg
            className="overview-qr__image"
            viewBox={`-${QUIET_ZONE} -${QUIET_ZONE} ${qr.size + QUIET_ZONE * 2} ${qr.size + QUIET_ZONE * 2}`}
            role="img"
            aria-label="Mã QR xem thử bản nháp"
            shapeRendering="crispEdges"
          >
            <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={qr.size + QUIET_ZONE * 2} height={qr.size + QUIET_ZONE * 2} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          <p>
            Mã hết hạn lúc{' '}
            {new Date(preview.expiresAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.
          </p>
          <div className="overview-qr__actions">
            <a className="btn btn--ghost" href={link} target="_blank" rel="noreferrer">
              Mở bản xem thử
            </a>
            <button type="button" className="btn btn--ghost" onClick={copyLink}>
              Sao chép link xem thử
            </button>
            <button type="button" className="btn btn--ghost" onClick={downloadQr}>
              Tải QR PNG
            </button>
          </div>
          {isLocalUrl(runtimeUrl) && <p className="muted">Link này chỉ mở được trên máy đang chạy bản thử.</p>}
        </>
      ) : (
        <>
          {expired && <p role="status">Mã đã hết hạn. Tạo mã mới để tiếp tục xem thử.</p>}
          <button type="button" className="btn" onClick={create} disabled={busy}>
            {busy ? 'Đang tạo mã…' : expired ? 'Tạo mã mới' : 'Tạo mã xem thử'}
          </button>
        </>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </div>
  );
}
