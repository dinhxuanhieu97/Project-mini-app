'use client';
import type { TemplateView } from '@saas/schema';
import Link from 'next/link';
import { InputIcon } from '../../../components/ui/InputIcon';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiFail, api } from '../../../lib/client';
import { FLASH_KEY, SHOP_KEY } from '../../../lib/session-keys';
import { ErrorBox } from '../../../components/ui/ui';
import { PhonePreview } from './TemplatePhone';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { LegalNotice } from '../../../components/ui/LegalNotice';
import { shopLimitMessage, type ShopQuota } from '../lib/shop-limit';

export function CreateShop({ template }: { template: TemplateView }) {
  /** undefined = đang kiểm tra đã đăng nhập chưa. */
  const [signedIn, setSignedIn] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [quota, setQuota] = useState<ShopQuota>();
  const limitMessage = shopLimitMessage(quota);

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
      sessionStorage.setItem(FLASH_KEY, 'Đã tạo cửa hàng. Sửa nội dung rồi bấm Xuất bản.');
      window.location.assign('/builder');
    } catch (err) {
      setError(
        err instanceof ApiFail && err.code === 'EMAIL_TAKEN' ? new Error('Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.') : err,
      );
      setBusy(false);
    }
  }

  if (signedIn === undefined) return <div className="g-skel" style={{ height: 420 }} aria-label="Đang tải" />;
  return (
    <form className="card g-form" onSubmit={submit} method="post">
      <h1>Tạo cửa hàng từ mẫu</h1>
      <div className="g-picked">
        <div className="g-mini">
          <PhonePreview template={template} width={64} framed />
        </div>
        <div>
          <span className="g-ind">Mẫu đã chọn</span>
          <br />
          <strong>{template.name}</strong>
          <br />
          <Link href="/kho-mau">Đổi mẫu</Link>
        </div>
      </div>
      {signedIn && !limitMessage && <p className="muted g-note">Tạo cửa hàng mới từ mẫu này. Cửa hàng hiện tại giữ nguyên.</p>}
      {limitMessage && (
        <div className="alert alert--warn" role="status">
          {limitMessage} <Link href="/">Về cửa hàng hiện có</Link>
        </div>
      )}
      <ErrorBox error={error} />
      <label className="field">
        <span>Tên cửa hàng</span>
        <InputIcon icon="shop">
          <input name="shopName" required maxLength={120} placeholder={`Ví dụ: ${template.name}`} />
        </InputIcon>
      </label>
      {!signedIn && (
        <>
          <label className="field">
            <span>Tên của bạn</span>
            <InputIcon icon="user">
              <input name="name" required maxLength={120} autoComplete="name" />
            </InputIcon>
          </label>
          <label className="field">
            <span>Email</span>
            <InputIcon icon="email">
              <input name="email" type="email" required autoComplete="email" />
            </InputIcon>
          </label>
          <label className="field">
            <span>Mật khẩu (ít nhất 10 ký tự)</span>
            <InputIcon icon="password">
              <PasswordInput name="password" required minLength={10} autoComplete="new-password" />
            </InputIcon>
          </label>
        </>
      )}
      <button className="btn" disabled={busy || !!limitMessage}>
        {busy ? 'Đang tạo cửa hàng…' : 'Tạo cửa hàng'}
      </button>
      <LegalNotice action="createShop" />
      {!signedIn && (
        <Link className="btn btn--link" href={`/login?tiep=/kho-mau/${template.slug}/tao`}>
          Đã có tài khoản? Đăng nhập
        </Link>
      )}
      <p className="muted g-note">Cửa hàng có sẵn nội dung mẫu. Hãy sửa nội dung mẫu trước khi xuất bản.</p>
    </form>
  );
}
