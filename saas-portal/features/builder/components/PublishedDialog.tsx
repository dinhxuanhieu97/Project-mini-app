'use client';
import { useEffect, useId, useRef, useState } from 'react';

/** Hộp hiện ngay sau khi xuất bản: cho chủ tiệm bước tiếp theo và nói rõ Zalo chưa mở. */
export function PublishedDialog({ appUrl, onClose }: { appUrl: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(appUrl);
      setFeedback('Đã sao chép link.');
    } catch {
      setFeedback('Không sao chép được. Bạn mở bản web rồi sao chép địa chỉ nhé.');
    }
  }

  return (
    <dialog
      ref={dialog}
      className="release-confirm"
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section className="card stack">
        <h2 id={titleId}>Đã xuất bản</h2>
        <p>Bản web đã cập nhật. Cửa hàng chưa mở trên Zalo.</p>
        <div className="actions">
          <a className="btn" href={appUrl} target="_blank" rel="noreferrer">Mở bản web</a>
          <button type="button" className="btn btn--ghost" onClick={copy}>Sao chép link</button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>Đóng</button>
        </div>
        {feedback && <p role="status">{feedback}</p>}
      </section>
    </dialog>
  );
}
