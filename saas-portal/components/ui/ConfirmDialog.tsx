'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { InDialog } from './ui';

/** Khung hộp hỏi lại: Esc và bấm ra ngoài là hủy, đóng thì trả con trỏ về nút đã mở. `summary` được đọc kèm tiêu đề. */
export function ConfirmDialog({ title, summary, busy, onCancel, children, actions }: {
  title: string;
  summary: ReactNode;
  busy: boolean;
  onCancel: () => void;
  children?: ReactNode;
  actions: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const summaryId = useId();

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
    <InDialog.Provider value>
      <dialog
        ref={dialog}
        className="release-confirm"
        aria-labelledby={titleId}
        aria-describedby={summaryId}
        onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}
        onClick={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}
      >
        <section className="card stack" aria-busy={busy}>
          <h2 id={titleId}>{title}</h2>
          <div id={summaryId}>{summary}</div>
          {children}
          <div className="actions">{actions}</div>
        </section>
      </dialog>
    </InDialog.Provider>
  );
}
