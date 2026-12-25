'use client';
import { useState, type InputHTMLAttributes } from 'react';
import { useTranslations } from 'use-intl';
import { passwordPlaceholder } from '../../lib/password-placeholder';

/**
 * Ô mật khẩu có nút hiện/ẩn. Nhận mọi thuộc tính của <input> (name, required, value, onChange...),
 * kiểu luôn là password/text tùy nút; form vẫn đọc giá trị như ô thường.
 * `verified`: mật khẩu đã được máy chủ chấp nhận (vừa xác nhận, hoặc cấu hình đã lưu); nơi dùng tắt khi form bị sửa hoặc lỗi.
 */
export function PasswordInput({ verified, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { verified?: boolean }) {
  const t = useTranslations('common.password');
  const [shown, setShown] = useState(false);
  return (
    <span className="pw">
      <input {...props} placeholder={passwordPlaceholder(verified, props.placeholder)} type={shown ? 'text' : 'password'} />
      <button
        type="button"
        className="pw__toggle"
        onClick={() => setShown((s) => !s)}
        aria-label={t(shown ? 'hide' : 'show')}
        aria-pressed={shown}
        title={t(shown ? 'hide' : 'show')}
        disabled={props.disabled}
      >
        {shown ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
            <line x1="1" y1="1" x2="23" y2="23" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </span>
  );
}
