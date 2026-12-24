'use client';
import { useId } from 'react';

interface Option<T extends string> {
  value: T;
  label: string;
  /** Một dòng giải thích, chỉ hiện khi mục này đang được chọn. */
  help?: string;
}

interface Props<T extends string> {
  legend: string;
  name: string;
  options: readonly Option<T>[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}

/** Chọn một trong vài mục ngắn, dạng thanh nút liền nhau. Bên trong là radio thật nên phím mũi tên và trình đọc màn hình dùng như thường. */
export function Segmented<T extends string>({ legend, name, options, value, disabled, onChange }: Props<T>) {
  const id = useId();
  const help = options.find((o) => o.value === value)?.help;
  return (
    <fieldset className="segmented" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="segmented__bar">
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" className="sr-only" name={name} value={o.value} checked={o.value === value} aria-describedby={help && o.value === value ? id : undefined} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {help && (
        <small id={id} className="muted">
          {help}
        </small>
      )}
    </fieldset>
  );
}
