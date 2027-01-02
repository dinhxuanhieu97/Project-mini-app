'use client';
import { useTranslations } from 'use-intl';
import { useEffect, useId, useState, useLayoutEffect, useRef, type ReactNode, type ComponentProps } from 'react';
import { Icon } from './Icon';
const styles = {
  primary: 'bg-primary text-surface hover:bg-ink',
  plain: 'bg-surface border border-line hover:bg-canvas',
  soft: 'bg-primary-soft text-primary hover:bg-primary hover:text-surface',
  danger: 'bg-danger text-surface hover:bg-ink',
  quiet: 'hover:bg-primary-soft hover:text-primary',
};
export function Button({
  tone = 'primary',
  className = '',
  ...props
}: ComponentProps<'button'> & { tone?: keyof typeof styles }) {
  return (
    <button
      type="button"
      className={
        'inline-flex min-h-11 min-w-11 max-w-full items-center justify-center gap-2 rounded-control px-3 py-2 font-semibold transition-colors ' +
        styles[tone] +
        ' ' +
        className
      }
      {...props}
    />
  );
}
export function Label({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5">
      <span className="font-medium">{title}</span>
      {children}
    </label>
  );
}
export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <Label title={label}>
      <input {...props} />
    </Label>
  );
}
export function PasswordField({ label, ...props }: ComponentProps<'input'> & { label?: string }) {
  const t = useTranslations();
  const [show, toggle] = useState(false);
  const id = useId();
  return (
    <div className="relative">
      <Field
        id={id}
        label={label ?? t('common.password')}
        type={show ? 'text' : 'password'}
        name="password"
        required
        maxLength={128}
        autoComplete="current-password"
        placeholder={t('common.passwordHint')}
        className="pr-12"
        {...props}
      />
      <button
        type="button"
        className="absolute right-1 bottom-0 grid size-11 place-items-center text-muted"
        aria-controls={id}
        aria-label={show ? t('common.hide') : t('common.show')}
        onClick={() => toggle(!show)}
      >
        <Icon name={show ? 'hide' : 'eye'} />
      </button>
    </div>
  );
}
export function OtpField({ required = true, help }: { required?: boolean; help?: string }) {
  const t = useTranslations();
  return (
    <div>
      <Field
        label={t('common.otp')}
        name="otp"
        required={required}
        placeholder={t('common.otpHint')}
        autoComplete="one-time-code"
        maxLength={9}
        pattern="[0-9]{6}|[a-zA-Z0-9]{4}-[a-zA-Z0-9]{4}"
      />
      <p className="mt-1 text-sm text-muted">{help ?? t('common.otpHelp')}</p>
    </div>
  );
}
export function Dialog({
  title,
  close,
  children,
  busy = false,
  drawer = false,
}: {
  title: string;
  close?: () => void;
  children: ReactNode;
  busy?: boolean;
  drawer?: boolean;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={
        'max-h-dvh bg-surface p-4 text-ink shadow-xl ' +
        (drawer ? 'm-0 flex h-dvh w-72 max-w-11/12 flex-col' : 'm-auto w-11/12 max-w-11/12 rounded-panel sm:p-6 md:w-3/4 lg:w-3/5 xl:w-1/2')
      }
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return;
        const controls = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'a[href],button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex="0"]',
          ),
        ).filter((el) => el.getClientRects().length);
        const first = controls[0],
          last = controls.at(-1);
        if (!first || !last) {
          e.preventDefault();
          return;
        }
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
        if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close?.();
      }}
      onClose={(e) => {
        // Chrome cho Esc lần hai đóng thẳng, bỏ qua onCancel: mở lại nếu đang lưu hoặc hộp này không được tự đóng.
        const el = e.currentTarget;
        if (e.target !== el || el.open) return;
        if (close && !busy) close();
        else el.showModal();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget || busy) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close?.();
      }}
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        {close && (
          <Button tone="quiet" aria-label={t('common.close')} disabled={busy} onClick={close}>
            <Icon name="close" />
          </Button>
        )}
      </div>
      {children}
    </dialog>
  );
}
export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-control bg-danger/5 p-3 text-danger">
      {children}
    </div>
  );
}
export function Toast({ message, close }: { message: string; close: () => void }) {
  const t = useTranslations();
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const timer = setTimeout(() => shut.current(), 7000);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <div
      role="status"
      className="fixed right-3 bottom-4 left-3 z-30 flex items-center gap-3 overflow-hidden rounded-card border border-line bg-surface p-3 text-success shadow-lg sm:left-auto sm:max-w-md"
    >
      <Icon name="check" />
      <span className="grow">{message}</span>
      <Button tone="quiet" aria-label={t('common.dismiss')} onClick={close}>
        <Icon name="close" />
      </Button>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left animate-[countdown_7s_linear_forwards] bg-success motion-reduce:hidden" />
    </div>
  );
}
