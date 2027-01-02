'use client';
import { useTranslations } from 'use-intl';
import { LocalePicker } from '../../components/ui/LocaleSwitch';
import { useContext, useEffect, useRef, useState } from 'react';
import { api, Portal, RequestError } from '../../lib/client';
import { Field, PasswordField, Button, OtpField, ErrorBox } from '../../components/ui/Controls';
import { Brand } from '../../components/ui/Icon';
export function Settings() {
  const t = useTranslations();
  return (
    <a href={useContext(Portal)} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
      {t('auth.settings')}
    </a>
  );
}
type LoginProps = { email?: string; success?: () => void | Promise<void> };
export function Login({ email, success }: LoginProps) {
  const t = useTranslations();
  const ref = useRef<HTMLFormElement>(null);
  const [otpRequired, setOtpRequired] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState<RequestError>();
  useEffect(() => {
    if (busy || (error?.code !== 'OTP_REQUIRED' && error?.code !== 'INVALID_OTP')) return;
    const otp = ref.current?.querySelector<HTMLInputElement>('[name=otp]');
    if (!otp) return;
    if (error.code === 'INVALID_OTP') otp.value = '';
    otp.focus();
  }, [busy, error]);
  return (
    <form
      ref={ref}
      method="post"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const body = Object.fromEntries(new FormData(form));
        setBusy(true);
        fail(undefined);
        try {
          await api('auth/login', body);
          if (success) await success();
          else location.replace('/');
        } catch (err) {
          const error = err as RequestError;
          if (error.code === 'OTP_REQUIRED') setOtpRequired(true);
          fail(error);
          setBusy(false);
        }
      }}
    >
      <fieldset className="grid min-w-0 gap-5" disabled={busy}>
        <div className="grid gap-4">
          <Field
            label={t('auth.email')}
            name="email"
            type="email"
            autoComplete="username"
            placeholder={t('common.emailHint')}
            required
            maxLength={254}
            defaultValue={email}
            readOnly={!!email}
            onChange={() => {
              setOtpRequired(false);
              if (error?.code === 'OTP_REQUIRED' || error?.code === 'INVALID_OTP') fail(undefined);
            }}
          />
          <PasswordField label={t('auth.password')} />
          <OtpField required={otpRequired} help={otpRequired ? undefined : t('auth.otpHelp')} />
        </div>
        {error && (
          <ErrorBox>
            {error.code === 'STAFF_2FA_REQUIRED' ? (
              <>{t.rich('auth.required', { settings: () => <Settings /> })}</>
            ) : (
              error.code === 'OTP_REQUIRED' ? t('auth.otpRequired') : error.message
            )}
          </ErrorBox>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? t('auth.checking') : t('common.login')}
        </Button>
      </fieldset>
    </form>
  );
}
export function LoginPage() {
  const t = useTranslations();
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="min-w-0 w-full max-w-md rounded-panel border border-line bg-surface p-4 shadow-sm sm:p-9">
        <header className="flex items-center justify-between gap-3">
          <Brand />
          <LocalePicker />
        </header>
        <h1 className="mt-8 text-2xl font-bold">{t('common.login')}</h1>
        <p className="mt-1 mb-6 text-muted">{t('auth.intro')}</p>
        <Login />
      </section>
    </main>
  );
}
