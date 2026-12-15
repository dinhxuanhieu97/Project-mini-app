'use client';
import type { SetupStatus } from '@saas/schema';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/client';
import { sampleReminder } from '../../setup/lib/setup';

/** Hiện từ lúc đổi mẫu tới khi xuất bản hoặc quay lại (còn cả khi tải lại trang). */
export function SwitchedNotice({ merchantId, templateName, disabled, onRestore }: { merchantId: string; templateName?: string; disabled: boolean; onRestore: () => void }) {
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState<SetupStatus>();

  useEffect(() => {
    // Không đọc được thì bỏ lời nhắc hàng mẫu; phần quay lại vẫn dùng được.
    api<SetupStatus>('/api/proxy/manage/setup', { merchantId }).then(setStatus, () => undefined);
  }, [merchantId]);

  const samples = status && sampleReminder(status);
  return (
    <section className="card switched" aria-labelledby="switched-title">
      <strong id="switched-title">{templateName ? `Đã đổi sang mẫu ${templateName}` : 'Bạn đã đổi mẫu'}. Khách chưa thấy.</strong>
      {samples && (
        <p className="muted">
          {samples.text} <Link href={samples.href}>{samples.label}</Link>
        </p>
      )}
      {asking ? (
        <div role="group" aria-labelledby="switched-ask">
          <p id="switched-ask">Quay lại giao diện trước khi đổi mẫu? Những chỗ bạn sửa trong trang Giao diện sau khi đổi mẫu sẽ mất. Hàng và đơn không ảnh hưởng.</p>
          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => setAsking(false)} disabled={disabled} autoFocus>
              Giữ mẫu mới
            </button>
            <button type="button" className="btn" onClick={onRestore} disabled={disabled}>
              Quay lại giao diện cũ
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={() => setAsking(true)} disabled={disabled}>
            Quay lại giao diện cũ
          </button>
        </div>
      )}
    </section>
  );
}
