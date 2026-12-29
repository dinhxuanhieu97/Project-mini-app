import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LOCALES } from '../../lib/i18n/locales';
import { baseMessages } from '../../lib/i18n/page-messages';
import { I18nProvider } from '../../lib/i18n/provider';
import { publicLinks, registerUrl } from '../../lib/public-links';
import { PublicHeader } from './PublicHeader';

function header(mode: 'guest' | 'signed' | 'account' | 'bare') {
  return renderToStaticMarkup(createElement(I18nProvider, { locale: 'vi', open: LOCALES, messages: baseMessages('vi') },
    createElement(PublicHeader, { links: publicLinks(null).header, mode }),
  ));
}

it('đăng nhập luôn ở ngoài ngăn kéo, trang đăng nhập có nút ngôn ngữ, trang mở từ thư thì không', () => {
  const home = header('guest');
  expect(home.split('<dialog')[0]).toContain('href="/login"');
  expect(home).toContain(registerUrl);
  expect(home).toContain('locale-pick');
  const login = header('account');
  expect(login).toContain('href="/#tinh-nang"');
  expect(login).not.toContain('href="/login');
  expect(login).toContain('locale-pick');
  expect(header('bare')).not.toContain('locale-pick');
  expect(header('bare')).not.toContain('href="/login');
});

it('đã đăng nhập thì mời về cửa hàng, không mời đăng nhập hay tạo cửa hàng', () => {
  const html = header('signed');
  expect(html).toContain('Về cửa hàng của tôi');
  expect(html).not.toContain('href="/login');
  expect(html).toContain('locale-pick');
});
