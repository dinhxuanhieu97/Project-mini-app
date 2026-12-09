'use client';
import type { AppConfig } from '@saas/schema';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../lib/client';
import { describePublish } from '../lib/publish-diff';
import { ErrorBox } from '../../../components/ui/ui';

/**
 * Hỏi lại trước khi xuất bản và cho xem bản nháp khác gì so với bản khách đang thấy.
 * Nằm ngay trên trang (không dùng window.confirm: khung trình duyệt nhúng tự trả lời "Hủy").
 */
export function PublishConfirm({
  base,
  merchantId,
  draft,
  liveVersion,
  busy,
  onConfirm,
  onCancel,
}: {
  /** `/api/proxy/manage/apps/<appId>` */
  base: string;
  merchantId: string;
  draft: AppConfig;
  /** 0 = chưa xuất bản lần nào. */
  liveVersion: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [live, setLive] = useState<AppConfig | null>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (!liveVersion) return setLive(null);
    let cancelled = false;
    api<{ config: AppConfig }>(`${base}/releases/${liveVersion}`, { merchantId })
      .then((r) => !cancelled && setLive(r.config))
      .catch((e) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [base, merchantId, liveVersion]);

  const changes = useMemo(() => (live === undefined ? null : describePublish(live, draft)), [live, draft]);
  const loading = changes === null && !error;

  return (
    <section className="card" role="group" aria-labelledby="publish-confirm-title">
      <h2 id="publish-confirm-title">Xuất bản phiên bản {liveVersion + 1}?</h2>
      <p className="muted">Khách thấy giao diện mới ngay sau khi xuất bản. Muốn quay lại, chạy lại bản cũ ở mục Lịch sử.</p>
      {loading && <p className="muted">Đang so với bản khách đang thấy…</p>}
      {error !== undefined && (
        <>
          <ErrorBox error={error} />
          <p className="muted">Không so được với bản đang chạy. Bạn vẫn có thể xuất bản.</p>
        </>
      )}
      {changes && changes.length > 0 && (
        <>
          <p>
            <strong>{liveVersion ? 'So với bản khách đang thấy:' : 'Nội dung xuất bản:'}</strong>
          </p>
          <ul>
            {changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      )}
      {changes && changes.length === 0 && <p>Giao diện không khác bản khách đang thấy. Xuất bản sẽ chỉ tạo thêm một phiên bản mới.</p>}
      <div className="actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy} autoFocus>
          Quay lại
        </button>
        <button type="button" className="btn" onClick={onConfirm} disabled={busy || loading}>
          {busy ? 'Đang xuất bản…' : `Xuất bản phiên bản ${liveVersion + 1}`}
        </button>
      </div>
    </section>
  );
}
