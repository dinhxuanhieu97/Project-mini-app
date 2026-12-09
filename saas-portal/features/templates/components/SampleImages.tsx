'use client';
import type { SampleImagesResult, SampleImagesStatus } from '@saas/schema';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/client';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';

const URL = '/api/proxy/manage/sample-images';

/** Chỉ hiện khi cửa hàng còn ảnh mẫu cũ (hoặc vừa cập nhật xong). */
export function SampleImages({ onUpdated }: { onUpdated: () => void }) {
  const { shop, canEdit } = useShop();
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
      <div className="alert alert--ok" role="status">
        Đã cập nhật ảnh ở {done} mục. Ảnh chỉ để minh họa, hãy thay bằng ảnh thật của cửa hàng khi có.
      </div>
    );
  }
  if (!outdated) return null;
  return (
    <section className="card">
      <h2>Ảnh mẫu mới</h2>
      <p className="muted">{outdated} mục vẫn dùng ảnh mẫu cũ. Đổi sang ảnh chụp mới; tên, giá và ảnh bạn tự tải lên giữ nguyên.</p>
      <ErrorBox error={error} />
      {!canEdit ? (
        <p className="muted">Chủ shop hoặc quản trị viên mới cập nhật được.</p>
      ) : asking ? (
        // Xác nhận ngay trên thẻ, không dùng window.confirm (có trình duyệt nhúng tự trả lời "Hủy").
        <div role="group" aria-labelledby="sample-confirm">
          <p id="sample-confirm">
            Thay ảnh mẫu cũ ở {outdated} mục? Khách thấy ảnh mới ngay, không cần xuất bản. Không hoàn tác được.
          </p>
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)} disabled={busy} autoFocus>
              Giữ ảnh cũ
            </button>
            <button type="button" className="btn" onClick={update} disabled={busy}>
              {busy ? 'Đang thay ảnh…' : 'Thay ảnh'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn" onClick={() => setAsking(true)}>
          Cập nhật ảnh mẫu
        </button>
      )}
    </section>
  );
}
