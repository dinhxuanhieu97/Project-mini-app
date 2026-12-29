import '@fontsource/be-vietnam-pro/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/vietnamese-500.css';
import '@fontsource/be-vietnam-pro/vietnamese-600.css';
import '@fontsource/be-vietnam-pro/vietnamese-700.css';
import '@fontsource/be-vietnam-pro/latin-400.css';
import '@fontsource/be-vietnam-pro/latin-500.css';
import '@fontsource/be-vietnam-pro/latin-600.css';
import '@fontsource/be-vietnam-pro/latin-700.css';
import './public.css';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { SIGNED_COOKIE } from '../../lib/guest-home';
import { translator } from '../../lib/i18n/messages';
import { getLocale } from '../../lib/i18n/server';
import { publicLinks } from '../../lib/public-links';
import { siteUrl } from '../../lib/site-url';
import { PublicFooter } from './PublicFooter';
import { PublicHeader } from './PublicHeader';

/**
 * Header và footer chung của mọi trang ngoài khung quản trị (S571, S573).
 * `main`: lớp của phần nội dung. `mode`: trang có form tài khoản, header không mời đăng nhập hay tạo cửa hàng.
 * `bare` bỏ cả nút ngôn ngữ, dành cho trang mở từ thư: đổi tiếng là tải lại trang, sẽ mất mã trong liên kết.
 */
export async function PublicFrame({ main = 'lp-plain', mode, children }: { main?: string; mode?: 'account' | 'bare'; children: ReactNode }) {
  const t = translator(await getLocale(), 'common');
  const signed = !!(await cookies()).get(SIGNED_COOKIE)?.value;
  const links = publicLinks(siteUrl());
  return (
    <div className="lp-frame">
      <a className="lp-skip" href="#lp-main">{t('public.skip')}</a>
      <PublicHeader links={links.header} mode={mode ?? (signed ? 'signed' : 'guest')} />
      <main id="lp-main" className={main} tabIndex={-1}>{children}</main>
      <PublicFooter columns={links.footer} t={t} />
    </div>
  );
}
