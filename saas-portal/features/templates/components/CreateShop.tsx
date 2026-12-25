'use client';
import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'use-intl';
import { ApiFail, api } from '../../../lib/client';
import { useInShell } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { PhonePreview } from './TemplatePhone';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LegalNotice } from '../../../components/ui/LegalNotice';
import { useTemplateText } from './useTemplateText';
import { enterNewShop, openNewShop } from '../lib/new-shop';
import { shopLimitMessage, type ShopQuota } from '../lib/shop-limit';

/** Tạo cửa hàng đầu tiên từ mẫu. Đã có cửa hàng thì trang xem trước mẫu có đủ lựa chọn (`UseTemplate`). */
export function CreateShop({ template }: { template: TemplateView }) {
  const t = useTranslations('templates');
  const ex = useTranslations('common.example');
  const text = useTemplateText()(template);
  /** undefined = đang kiểm tra đã đăng nhập chưa. */
  const [signedIn, setSignedIn] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  // Máy chủ đã nhận mà phản hồi hỏng: khóa nút đến khi tải lại, kẻo tạo thêm một cửa hàng nữa (S481).
  const [maybeMade, setMaybeMade] = useState(false);
  const [error, setError] = useState<unknown>();
  const [quota, setQuota] = useState<ShopQuota>();
  const limitMessage = shopLimitMessage(quota, t);
  const hasShop = useInShell();
  const router = useRouter();
  useEffect(() => {
    if (hasShop) router.replace(`/kho-mau/${template.slug}`);
  }, [hasShop, router, template.slug]);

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
    const form = new FormData(e.currentTarget);
    try {
      if (signedIn) {
        await openNewShop({ shopName: String(form.get('shopName')), templateSlug: template.slug, importSample: form.has('importSample') }, t('create.done'));
      } else {
        const made = await api<{ merchants: { id: string }[] }>('/api/auth/register', { method: 'POST', json: { ...Object.fromEntries(form), templateSlug: template.slug } });
        enterNewShop(made.merchants[0]!.id, t('create.done'));
      }
    } catch (err) {
      setError(
        err instanceof ApiFail && err.code === 'EMAIL_TAKEN' ? new Error(t('create.emailTaken')) : err,
      );
      setBusy(false);
      setMaybeMade(err instanceof ApiFail && err.code === 'BAD_RESPONSE');
    }
  }

  if (signedIn === undefined || hasShop) return <div className="g-skel" style={{ height: 420 }} aria-label={t('loading')} />;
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
      {signedIn && (
        <label className="g-use__pick">
          <input type="checkbox" name="importSample" defaultChecked />
          <span>
            <strong>{t('use.newDemo')}</strong>
            <small className="muted">{t('use.newDemoHelp')}</small>
          </span>
        </label>
      )}
      <button className="btn" disabled={busy || maybeMade || !!limitMessage}>
        {t(busy ? 'create.creating' : 'create.submit')}
      </button>
      <LegalNotice action="createShop" />
      {!signedIn && (
        <Link className="btn btn--link" href={`/login?tiep=/kho-mau/${template.slug}/tao`}>
          {t('create.haveAccount')}
        </Link>
      )}
      {!signedIn && <p className="muted g-note">{t('create.note')}</p>}
    </form>
  );
}
