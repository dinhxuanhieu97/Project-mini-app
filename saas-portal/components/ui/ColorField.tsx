'use client';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { colorPending, parseColor } from '../../lib/color';

/** Báo cho trang cha biết ô màu nào đang chờ bấm OK (S225). Ngoài Builder thì không làm gì. */
export const ColorPendingContext = createContext<(key: string, pending: boolean) => void>(() => undefined);

/**
 * Chọn màu bằng bảng màu hoặc gõ mã, bấm OK mới áp dụng.
 * Không bọc trong <label>: chỉ bấm đúng ô màu mới mở bảng màu.
 */
export function ColorField({ label, value = '', onChange, children }: { label: string; value?: string; onChange: (v: string) => void; children?: ReactNode }) {
  const t = useTranslations('common');
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  const input = useRef<HTMLInputElement>(null);
  const parsed = parseColor(text);
  const pending = colorPending(text, value);
  const report = useContext(ColorPendingContext);
  const key = useId();
  useEffect(() => report(key, pending), [report, key, pending]);
  useEffect(() => () => report(key, false), [report, key]);
  const message = !pending ? '' : parsed ? t('color.confirm') : t('color.invalid');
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
        <input type="color" aria-label={t('color.palette', { label })} value={(parsed ?? (value || '#ffffff')).slice(0, 7)} onChange={(e) => setText(e.target.value)} />
        <input
          ref={input}
          className="color-field__code"
          aria-label={t('color.code', { label })}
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
          {t('color.ok')}
        </button>
        {pending && (
          <button type="button" className="btn btn--link" onClick={() => setText(value)}>
            {t('cancel')}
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
