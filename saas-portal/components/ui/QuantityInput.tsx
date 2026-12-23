'use client';
import { useId, type KeyboardEvent } from 'react';
import { useTranslations } from 'use-intl';

const clean = (text: string, max: number) => text.replace(/\D/g, '').slice(0, String(max).length);

/** Ô số nguyên có nút − và +. Giá trị là chữ đang gõ (trống được), nơi dùng tự quyết khi nào lưu. */
export function QuantityInput({ value, onChange, label, max, required, placeholder }: { value: string; onChange: (value: string) => void; label: string; max: number; required?: boolean; placeholder?: string }) {
  const t = useTranslations('common.quantity');
  const id = useId();
  const n = Number(value || 0);
  const go = (to: number) => onChange(String(Math.max(0, Math.min(max, to))));
  const keys: Record<string, number> = { ArrowUp: n + 1, ArrowDown: n - 1, PageUp: n + 10, PageDown: n - 10 };
  const onKeyDown = (e: KeyboardEvent) => {
    const to = keys[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  };
  // Ô số đã đổi được bằng phím nên hai nút không nhận Tab; chặn mousedown để không kéo con trỏ khỏi ô đang gõ.
  const step = (by: number, text: string, disabled: boolean) => (
    <button type="button" className="qty__step" tabIndex={-1} aria-controls={id} aria-label={text} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => go(n + by)}>
      {by < 0 ? '−' : '+'}
    </button>
  );
  return (
    <span className="qty">
      {step(-1, t('less', { label }), n <= 0)}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        role="spinbutton"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value === '' ? undefined : n}
        autoComplete="off"
        value={value}
        required={required}
        placeholder={placeholder}
        onChange={(e) => onChange(clean(e.target.value, max))}
        onBlur={() => n > max && go(max)}
        onKeyDown={onKeyDown}
      />
      {step(1, t('more', { label }), n >= max)}
    </span>
  );
}
