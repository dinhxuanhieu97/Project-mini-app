'use client';
import { useTranslations, useLocale } from 'use-intl';
import { useState, useRef, useEffect, type ReactNode } from 'react';
import { useSession } from '../../lib/client';
import { confirmation } from '../../lib/rules';
import { Button, Dialog, ErrorBox, Field, OtpField, PasswordField } from './Controls';

export function ConfirmDialog({
  title,
  submit,
  level,
  kind,
  reasonHint,
  children,
  close,
  save,
  disabled = false,
  danger = false,
  instead,
}: {
  title: string;
  submit: string;
  level: 1 | 2 | 3;
  reasonHint?: string;
  /** `own`: thao tác trên tài khoản của chính mình, không hỏi lý do. */
  kind?: 'issue' | 'note' | 'own';
  children: ReactNode;
  close: () => void;
  save: (input: Record<string, string>) => Promise<string>;
  disabled?: boolean;
  danger?: boolean;
  /** Thay nút gửi khi việc này không làm được và có việc khác nên làm. */
  instead?: ReactNode;
}) {
  const t = useTranslations();
  const { me, done } = useSession();
  const fields = confirmation(level, me.twoFactorEnabled, kind);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('');
  const locale = useLocale();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    fail('');
    function clear() {
      fail('');
      for (const field of ref.current!.querySelectorAll<HTMLInputElement>('[name=password],[name=current],[name=otp],[name=webhookKey],[name=token]')) field.value = '';
    }
    window.addEventListener('expired', clear);
    return () => window.removeEventListener('expired', clear);
  }, [locale]);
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
          // Câu "đã xong" của thao tác trước không được nằm cạnh thao tác này, nhất là khi nó lỗi (S146, S558).
          done('');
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
              label={t('common.reason')}
              name="reason"
              required
              pattern=".*\S.*"
              maxLength={300}
              placeholder={reasonHint ?? (level === 3 ? t('common.reasonTeam') : t('common.reasonInvoice'))}
            />
          )}
          {fields.includes('note') && (
            <Field
              label={t('common.note')}
              name="note"
              required
              pattern=".*\S.*"
              maxLength={300}
              placeholder={t('common.noteExample')}
            />
          )}
          {fields.includes('password') && (
            <>
              <input type="text" hidden tabIndex={-1} aria-hidden="true" autoComplete="username" readOnly value={me.email} />
              <PasswordField />
            </>
          )}
          {fields.includes('otp') && <OtpField />}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <Button tone="plain" onClick={close}>
              {t('common.keep')}
            </Button>
            {instead || (
              <Button type="submit" tone={danger ? 'danger' : 'primary'} disabled={disabled || busy}>
                {busy ? t('common.save') : submit}
              </Button>
            )}
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
