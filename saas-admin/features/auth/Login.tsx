'use client';
import { useTranslations, useLocale } from 'use-intl';
import { LocaleSwitch } from '../../components/ui/LocaleSwitch';
import { useContext, useState } from 'react';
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
export function Login(props: LoginProps) {
  const [draft, setDraft] = useState('');
  return <LoginForm key={useLocale()} {...props} draft={draft} setDraft={setDraft} />;
}
function LoginForm({ email, success, draft, setDraft }: LoginProps & { draft: string; setDraft: (value: string) => void }) {
  const t = useTranslations();
  const [otp, step] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState<RequestError>();
  return (
    <form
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
          if (error.code === 'OTP_REQUIRED') {
            step(true);
            requestAnimationFrame(() => form.querySelector<HTMLInputElement>('[name=otp]')?.focus());
          } else fail(error);
          setBusy(false);
        }
      }}
    >
      <fieldset className="grid min-w-0 gap-5" disabled={busy}>
        {otp && <p>{t.rich('auth.verify', { account: email || t('auth.account'), b: (text) => <strong>{text}</strong> })}</p>}
        <div className={otp ? 'hidden' : 'grid gap-4'}>
          <Field
            label={t('auth.email')}
            name="email"
            type="email"
            autoComplete="username"
            placeholder={t('common.emailHint')}
            required
            maxLength={254}
            defaultValue={email ?? draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            readOnly={!!email}
          />
          <PasswordField label={t('auth.password')} />
        </div>
        {otp && <OtpField />}
        {error && (
          <ErrorBox>
            {error.code === 'STAFF_2FA_REQUIRED' ? (
              <>{t.rich('auth.required', { settings: () => <Settings /> })}</>
            ) : (
              error.message
            )}
          </ErrorBox>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? t('auth.checking') : otp ? t('auth.confirm') : t('common.login')}
        </Button>
        {otp && (
          <Button
            tone="quiet"
            onClick={() => {
              step(false);
              fail(undefined);
            }}
          >
            {t('auth.back')}
          </Button>
        )}
        <LocaleSwitch disabled={busy} />
      </fieldset>
    </form>
  );
}
export function LoginPage() {
  const t = useTranslations();
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="min-w-0 w-full max-w-md rounded-panel border border-line bg-surface p-4 shadow-sm sm:p-9">
        <Brand />
        <h1 className="mt-8 text-2xl font-bold">{t('common.login')}</h1>
        <p className="mt-1 mb-6 text-muted">{t('auth.intro')}</p>
        <Login />
      </section>
    </main>
  );
}
