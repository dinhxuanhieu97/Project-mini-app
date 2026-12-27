'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button, ErrorBox, Field } from '../../components/ui/Controls';
import { Heading, Panel, StatusBadge } from '../../components/ui/List';
import { api, useSession } from '../../lib/client';
import { Devices } from './Devices';
import { SignIn } from './SignIn';

function Personal() {
  const t = useTranslations();
  const { me, done, update } = useSession();
  const [name, setName] = useState(me.name),
    [busy, setBusy] = useState(false),
    [error, fail] = useState('');
  const next = name.trim();
  return (
    <Panel title={t('account.personal')} detail={t('account.personalHint')}>
      <form
        method="post"
        className="mt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !next || next === me.name) return;
          fail('');
          setBusy(true);
          try {
            const saved = await api<{ name: string }>('account', { name: next }, 'PUT');
            update(saved);
            setName(saved.name);
            done(t('account.saved'));
          } catch (err) {
            fail((err as Error).message);
          }
          setBusy(false);
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <Field
            label={t('account.name')}
            name="name"
            required
            maxLength={120}
            autoComplete="name"
            placeholder={t('account.nameHint')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="font-medium text-muted">{t('account.email')}</dt>
              <dd className="mt-1 break-words">{me.email}</dd>
            </div>
            <div>
              <dt className="font-medium text-muted">{t('common.role')}</dt>
              <dd className="mt-1">
                <StatusBadge>{t(`common.${me.role}`)}</StatusBadge>
              </dd>
            </div>
          </dl>
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex justify-end border-t border-line pt-4">
            <Button type="submit" className="disabled:opacity-50" disabled={busy || !next || next === me.name}>
              {busy ? t('common.save') : t('account.save')}
            </Button>
          </div>
        </fieldset>
      </form>
    </Panel>
  );
}

/** Tài khoản của chính người đang đăng nhập (S538). */
export function Account() {
  const t = useTranslations();
  // Đổi mật khẩu hay bật 2 lớp thì máy khác bị đăng xuất, danh sách phải tải lại.
  const [version, bump] = useState(0);
  return (
    <>
      <Heading title={t('shell.profile')} detail={t('account.intro')} />
      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          <Personal />
          <SignIn changed={() => bump((n) => n + 1)} />
        </div>
        <Devices version={version} />
      </div>
    </>
  );
}
