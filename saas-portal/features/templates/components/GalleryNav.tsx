'use client';

import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { LocalePicker } from '../../../components/ui/LocaleSwitch';

/** Nút ở đầu Kho mẫu. `GalleryFrame` đã hỏi phiên một lần (`useSignedIn`) nên truyền kết quả xuống, không hỏi lại (S288). */
export function GalleryNav({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('templates');
  if (signedIn) {
    return (
      <Link className="btn" href="/">
        {t('toShop')}
      </Link>
    );
  }
  return (
    <>
      <LocalePicker signedIn={false} />
      <Link className="btn btn--ghost" href="/login">
        {t('signIn')}
      </Link>
      <Link className="btn" href="/login?che-do=dang-ky">
        {t('createShop')}
      </Link>
    </>
  );
}
