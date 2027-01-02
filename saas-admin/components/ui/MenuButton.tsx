'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Dòng trong bảng chọn. Chỉ nút `role="menuitem*"` nhận phím mũi tên. */
export const menuItem =
  'flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left hover:bg-canvas aria-checked:bg-primary-soft aria-checked:text-primary aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary';

/** Khối nổi mở từ một nút: bấm ra ngoài thì đóng, `close` trả tiêu điểm về nút. */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return { open, setOpen, root, trigger, close };
}

/** Nút mở bảng chọn, dùng chung cho ngôn ngữ và tài khoản: mũi tên để đi, Esc hoặc bấm ra ngoài để đóng. */
export function MenuButton({
  label,
  title,
  busy,
  className,
  face,
  place = 'top-full right-0 mt-2 w-44',
  children,
}: {
  label: string;
  title: string;
  busy?: boolean;
  className: string;
  face: ReactNode;
  /** Vị trí và bề rộng của bảng so với nút. */
  place?: string;
  children: (close: () => void) => ReactNode;
}) {
  const { open, setOpen, root, trigger, close } = usePopover();
  useEffect(() => {
    if (!open) return;
    const items = root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]');
    ([...(items ?? [])].find((el) => el.ariaChecked === 'true') ?? items?.[0])?.focus();
  }, [open]);
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        ref={trigger}
        aria-label={label}
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setOpen(true);
        }}
      >
        {face}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={title}
          className={
            'absolute z-30 grid gap-1 rounded-card border border-line bg-surface p-2 shadow-lg ' + place
          }
          onKeyDown={(e) => {
            if (e.key === 'Tab') return close();
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
              return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
            const i = items.indexOf(document.activeElement as HTMLElement);
            items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
          }}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
