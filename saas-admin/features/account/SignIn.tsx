'use client';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Button, Dialog, ErrorBox, Field, PasswordField } from '../../components/ui/Controls';
import { Panel, StatusBadge } from '../../components/ui/List';
import { api, useSession } from '../../lib/client';
import { qrModel } from '../../lib/qr';

type Setup = { secret: string; otpauthUri: string };
type Codes = { recoveryCodes: string[] };

function Row({ title, detail, children }: { title: ReactNode; detail: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <div className="font-semibold">{title}</div>
        <div className="mt-1 text-muted">{detail}</div>
      </div>
      {children}
    </div>
  );
}

export function SignIn({ changed }: { changed: () => void }) {
  const t = useTranslations();
  const { me, update } = useSession();
  const [action, open] = useState<'password' | 'off' | 'codes'>(),
    [setup, begin] = useState<Setup>(),
    [codes, show] = useState<string[]>(),
    [busy, setBusy] = useState(false),
    [error, fail] = useState('');
  const close = () => open(undefined);
  const secured = (input: Record<string, string>) => ({ password: input.password, code: input.otp });

  async function start() {
    fail('');
    setBusy(true);
    try {
      begin(await api<Setup>('account/2fa/setup', {}));
    } catch (err) {
      fail((err as Error).message);
    }
    setBusy(false);
  }
  return (
    <Panel title={t('account.signIn')}>
      <div className="divide-y divide-line">
        <Row title={t('account.password')} detail={t('account.passwordHint')}>
          <Button tone="plain" className="shrink-0" onClick={() => open('password')}>
            {t('account.change')}
          </Button>
        </Row>
        <Row
          title={
            <span className="flex flex-wrap items-center gap-2">
              {t('account.twoFactor')}
              <StatusBadge tone={me.twoFactorEnabled ? 'success' : 'warning'}>
                {me.twoFactorEnabled ? t('account.on') : t('account.off')}
              </StatusBadge>
            </span>
          }
          detail={me.twoFactorEnabled ? t('account.onHint') : t('account.offHint')}
        >
          {me.twoFactorEnabled ? (
            <Button tone="plain" className="shrink-0" onClick={() => open('off')}>
              {t('account.turnOff')}
            </Button>
          ) : (
            <Button className="shrink-0" disabled={busy} onClick={start}>
              {t('account.turnOn')}
            </Button>
          )}
        </Row>
        {me.twoFactorEnabled && (
          <Row title={t('account.codes')} detail={t('account.codesHint')}>
            <Button tone="plain" className="shrink-0" onClick={() => open('codes')}>
              {t('account.newCodes')}
            </Button>
          </Row>
        )}
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}

      {action === 'password' && (
        <ConfirmDialog
          level={1}
          kind="own"
          title={t('account.change')}
          submit={t('account.change')}
          close={close}
          save={async ({ current, password }) => {
            await api('account/password', { current, password });
            changed();
            return t('account.changed');
          }}
        >
          {/* Cho trình quản lý mật khẩu biết đang đổi mật khẩu của tài khoản nào. */}
          <input type="text" autoComplete="username" value={me.email} readOnly hidden />
          <PasswordField label={t('account.current')} name="current" />
          <PasswordField label={t('account.next')} autoComplete="new-password" minLength={10} placeholder={t('account.nextHint')} />
          <p className="text-muted">{t('account.changeNote')}</p>
        </ConfirmDialog>
      )}
      {action === 'off' && (
        <ConfirmDialog
          level={3}
          kind="own"
          danger
          title={t('account.turnOffTitle')}
          submit={t('account.turnOffButton')}
          close={close}
          save={async (input) => {
            await api('account/2fa/disable', secured(input));
            update({ twoFactorEnabled: false });
            return t('account.turnedOff');
          }}
        >
          <p>{t('account.turnOffNote')}</p>
        </ConfirmDialog>
      )}
      {action === 'codes' && (
        <ConfirmDialog
          level={3}
          kind="own"
          title={t('account.newCodesTitle')}
          submit={t('account.newCodes')}
          close={close}
          save={async (input) => {
            show((await api<Codes>('account/2fa/recovery-codes', secured(input))).recoveryCodes);
            return t('account.newCodesDone');
          }}
        >
          <p>{t('account.newCodesNote')}</p>
        </ConfirmDialog>
      )}
      {setup && (
        <ConfirmDialog
          level={1}
          kind="own"
          title={t('account.twoFactor')}
          submit={t('account.turnOn')}
          close={() => begin(undefined)}
          save={async ({ password, code }) => {
            show((await api<Codes>('account/2fa/enable', { password, code })).recoveryCodes);
            update({ twoFactorEnabled: true });
            changed();
            return t('account.turnedOn');
          }}
        >
          <Scan {...setup} />
        </ConfirmDialog>
      )}
      {codes && <Keep codes={codes} close={() => show(undefined)} />}
    </Panel>
  );
}

function Scan({ secret, otpauthUri }: Setup) {
  const t = useTranslations();
  const { size, path } = qrModel(otpauthUri);
  return (
    <>
      <p>{t('account.step1')}</p>
      <div className="grid justify-items-center gap-3">
        <svg
          role="img"
          aria-label={t('account.qr')}
          className="size-52 rounded-control border border-line"
          viewBox={`-4 -4 ${size + 8} ${size + 8}`}
          shapeRendering="crispEdges"
        >
          <rect x={-4} y={-4} width={size + 8} height={size + 8} className="fill-surface" />
          <path d={path} className="fill-ink" />
        </svg>
        <p className="text-center text-sm text-muted">
          {t.rich('account.manual', {
            secret,
            code: (text) => <code className="font-semibold break-all text-ink">{text}</code>,
          })}
        </p>
      </div>
      <p>{t('account.step2')}</p>
      <PasswordField />
      <Field
        label={t('account.code')}
        name="code"
        required
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        placeholder={t('account.codeHint')}
      />
      <p className="text-muted">{t('account.onNote')}</p>
    </>
  );
}

/** Mã chỉ hiện một lần: không đóng bằng Esc hay bấm ra ngoài, phải bấm nút xác nhận đã cất. */
function Keep({ codes, close }: { codes: string[]; close: () => void }) {
  const t = useTranslations();
  const [copied, set] = useState<boolean>();
  return (
    <Dialog title={t('account.codes')}>
      <div className="grid gap-4">
        <p>{t.rich('account.keepCodes', { n: codes.length, b: (text) => <strong>{text}</strong> })}</p>
        <ul className="grid grid-cols-2 gap-2 rounded-card bg-canvas p-4 text-center font-semibold tabular-nums sm:grid-cols-4">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        {copied === false && <ErrorBox>{t('account.copyFailed')}</ErrorBox>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button
            tone="plain"
            aria-live="polite"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(codes.join('\n'));
                set(true);
              } catch {
                set(false);
              }
            }}
          >
            {copied ? t('account.copied') : t('account.copy')}
          </Button>
          <Button onClick={close}>{t('account.stored')}</Button>
        </div>
      </div>
    </Dialog>
  );
}
