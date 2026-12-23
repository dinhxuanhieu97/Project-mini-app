'use client';
import Link from 'next/link';
import { useTranslations } from 'use-intl';

/** Câu đồng ý dưới nút đăng ký. */
export function LegalNotice({ action = 'register' }: { action?: 'register' | 'createShop' | 'createAccount' }) {
  const t = useTranslations('common.legal');
  return (
    <p className="muted legal-notice">
      {t.rich(`agree.${action}`, {
        terms: (text) => <Link href="/dieu-khoan">{text}</Link>,
        privacy: (text) => <Link href="/chinh-sach-du-lieu">{text}</Link>,
      })}
    </p>
  );
}
