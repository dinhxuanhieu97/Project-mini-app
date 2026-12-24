'use client';
import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ApiFail, api } from '../../../lib/client';
import { FLASH_KEY, SHOP_KEY } from '../../../lib/session-keys';
import { ErrorBox } from '../../../components/ui/ui';
import { PhonePreview } from './TemplatePhone';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LegalNotice } from '../../../components/ui/LegalNotice';
import { useTemplateText } from './useTemplateText';
import { shopLimitMessage, type ShopQuota } from '../lib/shop-limit';

export function CreateShop({ template }: { template: TemplateView }) {
  const t = useTranslations('templates');
  const ex = useTranslations('common.example');
  const text = useTemplateText()(template);
  /** undefined = đang kiểm tra đã đăng nhập chưa. */
  const [signedIn, setSignedIn] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [quota, setQuota] = useState<ShopQuota>();
  const limitMessage = shopLimitMessage(quota, t);

  useEffect(() => {
    // Không dùng api(): khách chưa đăng nhập vẫn phải ở lại trang này.
    fetch('/api/proxy/auth/me')
      .then(async (r) => {
        if (!r.ok) return setSignedIn(false);
        const me = (await r.json()) as { shops?: ShopQuota };
        setQuota(me.shops);
        setSignedIn(true);
      })
      .catch(() => setSignedIn(false));
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (limitMessage) return;
    setBusy(true);
    setError(undefined);
    const fields = { ...Object.fromEntries(new FormData(e.currentTarget)), templateSlug: template.slug };
    try {
      const id = signedIn
        ? (await api<{ id: string }>('/api/proxy/manage/shops', { method: 'POST', json: fields })).id
        : (await api<{ merchants: { id: string }[] }>('/api/auth/register', { method: 'POST', json: fields })).merchants[0]!.id;
      localStorage.setItem(SHOP_KEY, id);
      sessionStorage.setItem(FLASH_KEY, t('create.done'));
      window.location.assign('/builder');
    } catch (err) {
      setError(
        err instanceof ApiFail && err.code === 'EMAIL_TAKEN' ? new Error(t('create.emailTaken')) : err,
      );
      setBusy(false);
    }
  }

  if (signedIn === undefined) return <div className="g-skel" style={{ height: 420 }} aria-label={t('loading')} />;
  return (
    <form className="card g-form" onSubmit={submit} method="post">
      <h1>{t('create.title')}</h1>
      <div className="g-picked">
        <div className="g-mini">
          <PhonePreview template={template} width={64} framed firstScreen />
        </div>
        <div>
          <span className="g-ind">{t('create.picked')}</span>
          <br />
          <strong>{text.name}</strong>
          <br />
          <Link href="/kho-mau">{t('create.change')}</Link>
        </div>
      </div>
      {signedIn && !limitMessage && <p className="muted g-note">{t('create.another')}</p>}
      {limitMessage && (
        <div className="alert alert--warn" role="status">
          {limitMessage} <Link href="/">{t('create.toCurrent')}</Link>
        </div>
      )}
      <ErrorBox error={error} />
      <label className="field">
        <span>{t('create.shopName')}</span>
        <InputIcon icon="shop">
          <input name="shopName" required maxLength={120} placeholder={t('create.shopNameHint', { name: template.name })} />
        </InputIcon>
      </label>
      {!signedIn && (
        <>
          <label className="field">
            <span>{t('create.yourName')}</span>
            <InputIcon icon="user">
              <input name="name" placeholder={ex('personName')} required maxLength={120} autoComplete="name" />
            </InputIcon>
          </label>
          <label className="field">
            <span>{t('create.email')}</span>
            <InputIcon icon="email">
              <input name="email" type="email" placeholder={ex('email')} required autoComplete="email" />
            </InputIcon>
          </label>
          <label className="field">
            <span>{t('create.password')}</span>
            <InputIcon icon="password">
              <PasswordInput name="password" placeholder={ex('newPassword')} required minLength={10} autoComplete="new-password" />
            </InputIcon>
          </label>
        </>
      )}
      <button className="btn" disabled={busy || !!limitMessage}>
        {t(busy ? 'create.creating' : 'create.submit')}
      </button>
      <LegalNotice action="createShop" />
      {!signedIn && (
        <Link className="btn btn--link" href={`/login?tiep=/kho-mau/${template.slug}/tao`}>
          {t('create.haveAccount')}
        </Link>
      )}
      <p className="muted g-note">{t('create.note')}</p>
    </form>
  );
}
