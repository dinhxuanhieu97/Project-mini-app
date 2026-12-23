'use client';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { Icon } from '../../../components/ui/IconButton';

export interface RowMenuItem {
  label: string;
  danger?: boolean;
  run: () => void;
}

/** Nút "⋯" trên một lịch: các việc ít dùng. Đóng bằng Esc (trả focus về nút) hoặc bấm ra ngoài. */
export function RowMenu({ name, items, disabled }: { name: string; items: RowMenuItem[]; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const t = useTranslations('bookings.row');
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    pop.current?.scrollIntoView({ block: 'nearest' });
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <span className="row-menu" ref={box}>
      <button ref={button} type="button" className="btn btn--plain btn--square" aria-label={t('more', { name })} aria-haspopup="true" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        <Icon icon="more" />
      </button>
      {open && (
        <span className="row-menu__pop" ref={pop}>
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              className={i.danger ? 'row-menu__item row-menu__item--danger' : 'row-menu__item'}
              onClick={() => {
                setOpen(false);
                i.run();
              }}
            >
              {i.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
