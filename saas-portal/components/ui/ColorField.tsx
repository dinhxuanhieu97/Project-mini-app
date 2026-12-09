'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { colorPending, parseColor } from '../../lib/color';

/**
 * Chọn màu bằng bảng màu hoặc gõ mã, bấm OK mới áp dụng.
 * Không bọc trong <label>: chỉ bấm đúng ô màu mới mở bảng màu.
 */
export function ColorField({ label, value = '', onChange, children }: { label: string; value?: string; onChange: (v: string) => void; children?: ReactNode }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  const input = useRef<HTMLInputElement>(null);
  const parsed = parseColor(text);
  const pending = colorPending(text, value);
  const message = !pending ? '' : parsed ? 'Bấm OK để dùng màu này.' : 'Mã màu chưa đúng. Ví dụ: #2242E2.';
  // Trong form: chặn lưu khi còn màu chưa xác nhận, để không lưu nhầm màu cũ.
  useEffect(() => input.current?.setCustomValidity(message), [message]);

  const apply = () => {
    if (!pending || !parsed) return;
    setText(parsed);
    onChange(parsed);
  };

  return (
    <div className="color-field" role="group" aria-label={label}>
      <span className="color-field__label">{label}</span>
      <div className="color-field__row">
        <input type="color" aria-label={`Bảng màu: ${label}`} value={(parsed ?? (value || '#ffffff')).slice(0, 7)} onChange={(e) => setText(e.target.value)} />
        <input
          ref={input}
          className="color-field__code"
          aria-label={`Mã màu: ${label}`}
          value={text}
          placeholder="#2242E2"
          maxLength={9}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setText(e.target.value.trim())}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !pending) return;
            e.preventDefault();
            apply();
          }}
        />
        <button type="button" className="btn" disabled={!pending || !parsed} onClick={apply}>
          OK
        </button>
        {pending && (
          <button type="button" className="btn btn--link" onClick={() => setText(value)}>
            Hủy
          </button>
        )}
        {children}
      </div>
      {message && (
        <small className="color-field__hint" role="status">
          {message}
        </small>
      )}
    </div>
  );
}
