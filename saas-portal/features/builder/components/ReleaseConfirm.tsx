'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';

export interface ReleaseConfirmProps {
  shopName: string;
  liveVersion?: number;
  targetVersion?: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ReleaseConfirm({
  shopName, liveVersion, targetVersion, busy, onConfirm, onCancel, disabled = false, children,
}: ReleaseConfirmProps & { disabled?: boolean; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const summaryId = useId();
  const restore = targetVersion !== undefined;
  const target = restore ? `Phiên bản ${targetVersion}` : 'bản mới';

  useEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="release-confirm"
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}
    >
      <section className="card stack" aria-busy={busy}>
        <h2 id={titleId}>{restore ? 'Khôi phục phiên bản?' : 'Xuất bản giao diện mới?'}</h2>
        <div id={summaryId}>
          <p>Cửa hàng <strong>{shopName}</strong></p>
          <p><strong>{liveVersion ? `Phiên bản ${liveVersion}` : 'Chưa có phiên bản'} → {target}</strong></p>
          <p>Khách mở link web sẽ thấy {restore ? `phiên bản ${targetVersion}` : 'giao diện mới'}. Link và mã QR giữ nguyên.</p>
          {restore && <p>Bản nháp đang sửa giữ nguyên.</p>}
        </div>
        {children && <div className="release-confirm__details stack">{children}</div>}
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy} autoFocus>Quay lại</button>
          <button type="button" className="btn" onClick={onConfirm} disabled={busy || disabled}>
            {restore ? (busy ? 'Đang khôi phục…' : 'Khôi phục phiên bản') : (busy ? 'Đang xuất bản…' : 'Xuất bản')}
          </button>
        </div>
      </section>
    </dialog>
  );
}
