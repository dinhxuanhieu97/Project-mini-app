'use client';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { useSession } from '../../lib/client';
import { confirmation } from '../../lib/rules';
import { Button, Dialog, ErrorBox, Field, OtpField, PasswordField } from './Controls';

export function ConfirmDialog({
  title,
  submit,
  level,
  kind,
  children,
  close,
  save,
  disabled = false,
  danger = false,
}: {
  title: string;
  submit: string;
  level: 1 | 2 | 3;
  kind?: 'issue' | 'note';
  children: ReactNode;
  close: () => void;
  save: (input: Record<string, string>) => Promise<string>;
  disabled?: boolean;
  danger?: boolean;
}) {
  const { me, done } = useSession();
  const fields = confirmation(level, me.twoFactorEnabled, kind);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('');
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    function clear() {
      fail('');
      for (const field of ref.current!.querySelectorAll<HTMLInputElement>('[name=password],[name=otp]')) field.value = '';
    }
    window.addEventListener('expired', clear);
    return () => window.removeEventListener('expired', clear);
  }, []);
  return (
    <Dialog title={title} close={close} busy={busy}>
      <form
        method="post"
        ref={ref}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || disabled) return;
          const form = e.currentTarget;
          const input = Object.fromEntries(new FormData(form)) as Record<string, string>;
          fail('');
          setBusy(true);
          try {
            const message = await save(input);
            close();
            done(message);
          } catch (err) {
            fail((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          {children}
          {fields.includes('reason') && (
            <Field
              label="Lý do"
              name="reason"
              required
              pattern=".*\S.*"
              maxLength={300}
              placeholder={level === 3 ? 'Ví dụ: thay đổi phân công trực' : 'Ví dụ: ghi nhầm số 12 thành 21'}
            />
          )}
          {fields.includes('note') && (
            <Field
              label="Ghi chú"
              name="note"
              required
              pattern=".*\S.*"
              maxLength={300}
              placeholder="Ví dụ: đã đối chiếu biên lai"
            />
          )}
          {fields.includes('password') && <PasswordField />}
          {fields.includes('otp') && <OtpField />}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <Button tone="plain" onClick={close}>
              Giữ nguyên
            </Button>
            <Button type="submit" tone={danger ? 'danger' : 'primary'} disabled={disabled || busy}>
              {busy ? 'Đang lưu…' : submit}
            </Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
