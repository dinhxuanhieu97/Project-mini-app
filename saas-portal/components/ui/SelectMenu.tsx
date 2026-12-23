'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { matchTyped, placeMenu, selectKey } from '../../lib/select';

/** Tên ô vừa mất focus trong form, kể cả ô chọn tự dựng (nút mang `data-field`). */
export function fieldName(target: EventTarget): string | undefined {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return target.name;
  return target instanceof HTMLButtonElement ? target.dataset.field : undefined;
}

interface Option {
  value: string;
  label: string;
  /** Dòng phụ trong danh sách, ví dụ quyền của từng vai trò. */
  hint?: string;
}

interface Props {
  name?: string;
  label: ReactNode;
  /** Nhãn chỉ dành cho trình đọc màn hình, khi nhóm bên ngoài đã có nhãn hiện. */
  hideLabel?: boolean;
  options: Option[];
  /** Truyền `value` + `onChange` để điều khiển bằng state, hoặc `defaultValue` để form tự giữ. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Chữ trên nút khi chưa chọn gì; không phải một mục trong danh sách. */
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  /** Dòng lỗi hoặc ghi chú dưới ô. */
  children?: ReactNode;
}

/**
 * Ô chọn trong form, thay popup `<select>` do hệ điều hành vẽ (S164).
 * `<select>` thật vẫn nằm ẩn để FormData, `form.elements` và sự kiện `change` của form dùng như cũ;
 * nút mang `data-field` để form biết ô nào vừa mất focus (xem `fieldName`).
 */
export function SelectMenu({ name, label, hideLabel, options, value: controlled, defaultValue, onChange, placeholder, required, disabled, children, ...aria }: Props) {
  const t = useTranslations('common');
  const id = useId();
  const [own, setOwn] = useState(defaultValue ?? (placeholder === undefined ? (options[0]?.value ?? '') : ''));
  const value = controlled ?? own;
  const [missing, setMissing] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState({ up: false, maxHeight: 320 });
  const select = useRef<HTMLSelectElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const found = options.findIndex((o) => o.value === value);
  const selected = Math.max(found, 0);
  const shown = open && !disabled && options.length > 0;
  const wide = options.some((o) => o.hint);
  const invalid = aria['aria-invalid'] || missing;

  // `form.reset()` đặt lại `<select>` ẩn mà không phát `change`.
  useEffect(() => {
    const form = select.current?.form;
    if (!form) return;
    const sync = () => setTimeout(() => select.current && setOwn(select.current.value));
    form.addEventListener('reset', sync);
    return () => form.removeEventListener('reset', sync);
  }, []);

  // Chỉ cuộn trong danh sách, không kéo cả trang theo.
  useEffect(() => {
    const menu = list.current;
    const item = menu?.children[active] as HTMLElement | undefined;
    if (!menu || !item) return;
    if (item.offsetTop < menu.scrollTop) menu.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = item.offsetTop + item.offsetHeight - menu.clientHeight;
  }, [shown, active]);
  // Lúc mới mở, đặt mục đang trỏ vào giữa để thấy được hai phía.
  useEffect(() => {
    const menu = list.current;
    const item = menu?.querySelector<HTMLElement>('[data-active]');
    if (menu && item) menu.scrollTop = item.offsetTop - (menu.clientHeight - item.offsetHeight) / 2;
  }, [shown]);

  function show(index = selected) {
    const rect = button.current!.getBoundingClientRect();
    setAlignRight(rect.left + Math.max(rect.width, wide ? 256 : 0) > document.documentElement.clientWidth - 8);
    const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    const bar = document.querySelector('.bottom-nav')?.getBoundingClientRect();
    const bottom = bar?.height ? bar.top : (window.visualViewport?.height ?? window.innerHeight);
    setPlace(placeMenu(rect, { top, bottom }));
    setActive(index);
    setOpen(true);
  }

  function pick(index: number) {
    setOpen(false);
    const next = options[index]?.value;
    if (next === undefined || next === value) return;
    select.current!.value = next;
    select.current!.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = selectKey(e.key, { open: shown, active, selected, count: options.length });
    if (step) {
      e.preventDefault();
      e.stopPropagation();
      if (step.pick !== undefined) pick(step.pick);
      else if (step.open && !shown) show(step.active);
      else {
        setOpen(step.open);
        setActive(step.active);
      }
      return;
    }
    if (e.key === 'Tab') return setOpen(false);
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    const now = Date.now();
    const text = now - typed.current.at < 800 ? typed.current.text + e.key : e.key;
    typed.current = { text, at: now };
    const index = matchTyped(options.map((o) => o.label), text, shown ? active : selected);
    if (index < 0) return;
    e.preventDefault();
    if (shown) setActive(index);
    else show(index);
  }

  return (
    <div className="field select">
      <span id={`${id}-label`} className={hideLabel ? 'sr-only' : undefined} onClick={() => button.current?.focus()}>
        {label}
      </span>
      <div className="select__box">
        <select
          ref={select}
          className="sr-only"
          name={name}
          {...(controlled === undefined ? { defaultValue: own } : { value: controlled })}
          required={required}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            setMissing(false);
            setOwn(e.target.value);
            onChange?.(e.target.value);
          }}
          onFocus={() => button.current?.focus()}
          onInvalid={(e) => {
            // Ô thật bị ẩn nên bong bóng của trình duyệt chỉ sai chỗ; báo ngay dưới nút.
            e.preventDefault();
            setMissing(true);
            button.current?.focus();
          }}
        >
          {placeholder !== undefined && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          {...aria}
          aria-invalid={invalid}
          aria-required={required}
          ref={button}
          type="button"
          role="combobox"
          className="select__btn"
          data-field={name}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={shown}
          aria-controls={`${id}-list`}
          aria-labelledby={`${id}-label`}
          aria-activedescendant={shown ? `${id}-${active}` : undefined}
          onClick={(e) => {
            // Safari không tự focus nút khi bấm; thiếu focus thì bấm ra ngoài không đóng được.
            e.currentTarget.focus();
            if (shown) setOpen(false);
            else show();
          }}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => e.key === ' ' && e.preventDefault()}
          onBlur={() => setOpen(false)}
        >
          <span>{options[found]?.label ?? placeholder}</span>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {shown && (
          // Giữ focus ở nút khi bấm trong danh sách hoặc kéo thanh cuộn.
          <ul ref={list} id={`${id}-list`} role="listbox" aria-labelledby={`${id}-label`} className={['select__menu', place.up && 'select__menu--up', wide && 'select__menu--wide', alignRight && 'select__menu--right'].filter(Boolean).join(' ')} style={{ maxHeight: place.maxHeight }} onMouseDown={(e) => e.preventDefault()}>
            {options.map((o, index) => (
              <li
                key={o.value}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === found}
                data-active={index === active || undefined}
                className="select__item"
                onPointerMove={() => setActive(index)}
                onClick={() => pick(index)}
              >
                <span>
                  {o.label}
                  {o.hint && <small>{o.hint}</small>}
                </span>
                {index === found && (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12l5 5 9-10" />
                  </svg>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {missing && (
        <p className="field-error" role="alert">
          {t('select.missing')}
        </p>
      )}
      {children}
    </div>
  );
}
