'use client';
import { useContext, useState } from 'react';
import { api, Portal, RequestError } from '../../lib/client';
import { Field, PasswordField, Button, OtpField, ErrorBox } from '../../components/ui/Controls';
import { Brand } from '../../components/ui/Icon';
export function Settings() {
  return (
    <a href={useContext(Portal)} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
      Cài đặt trên Portal
    </a>
  );
}
export function Login({ email, success }: { email?: string; success?: () => void | Promise<void> }) {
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
        {otp && (
          <p>
            Nhập mã xác thực của <strong>{email || 'tài khoản vừa nhập'}</strong>.
          </p>
        )}
        <div className={otp ? 'hidden' : 'grid gap-4'}>
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="Ví dụ: an@example.com"
            required
            maxLength={254}
            defaultValue={email}
            readOnly={!!email}
          />
          <PasswordField label="Mật khẩu" />
        </div>
        {otp && <OtpField />}
        {error && (
          <ErrorBox>
            {error.code === 'STAFF_2FA_REQUIRED' ? (
              <>
                Đội ngũ yêu cầu xác thực 2 lớp. Mở <Settings />, bật xác thực 2 lớp rồi đăng nhập lại.
              </>
            ) : (
              error.message
            )}
          </ErrorBox>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang kiểm tra…' : otp ? 'Xác nhận mã' : 'Đăng nhập'}
        </Button>
        {otp && (
          <Button
            tone="quiet"
            onClick={() => {
              step(false);
              fail(undefined);
            }}
          >
            Quay lại
          </Button>
        )}
      </fieldset>
    </form>
  );
}
export function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="w-full max-w-md rounded-panel border border-line bg-surface p-6 shadow-sm sm:p-9">
        <Brand />
        <h1 className="mt-8 text-2xl font-bold">Đăng nhập</h1>
        <p className="mt-1 mb-6 text-muted">Dành cho đội vận hành nền tảng.</p>
        <Login />
      </section>
    </main>
  );
}
