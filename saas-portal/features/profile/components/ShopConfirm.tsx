'use client';
import { sameShopName } from '@saas/schema';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { PasswordInput } from '../../../components/ui/PasswordInput';
import { ErrorBox } from '../../../components/ui/ui';

/** Cảnh báo dùng chung cho mọi lối xóa hẳn (S176). */
export function PurgeWarning({ name }: { name: string }) {
  const t = useTranslations('profile');
  return (
    <div className="alert alert--error" role="alert">
      <b>{t('purge.title', { name })}</b>
      <ul>
        <li>{t('purge.data')}</li>
        <li>{t('purge.staff')}</li>
        <li>{t('purge.credit')}</li>
        <li>{t('purge.invoices')}</li>
      </ul>
    </div>
  );
}

/** Gõ lại tên cửa hàng và mật khẩu rồi mới bấm được. */
export function ShopConfirm({
  shopName,
  submitLabel,
  children,
  onSubmit,
  onCancel,
}: {
  shopName: string;
  submitLabel: string;
  children: ReactNode;
  /** Thành công thì nơi gọi chuyển trang; lỗi thì ném ra để hiện ở đây. */
  onSubmit: (confirm: { name: string; password: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations('profile');
  const ex = useTranslations('common.example');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const matched = sameShopName(name, shopName);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await onSubmit({ name, password });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {children}
      <ErrorBox error={error} />
      <label className="field">
        <span>{t('confirm.name')}</span>
        <input value={name} placeholder={ex('confirmShop')} onChange={(e) => setName(e.target.value)} autoComplete="off" required autoFocus />
        <small className="muted">{matched ? t('confirm.matched') : t('confirm.type', { name: shopName })}</small>
      </label>
      <label className="field">
        <span>{t('confirm.password')}</span>
        <PasswordInput value={password} placeholder={ex('password')} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
      <div className="actions">
        <button className="btn btn--danger" disabled={busy || !matched || !password}>
          {busy ? t('confirm.deleting') : submitLabel}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          {t('confirm.keep')}
        </button>
      </div>
    </form>
  );
}
