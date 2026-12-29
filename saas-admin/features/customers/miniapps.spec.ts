import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'use-intl';
import { LOCALES } from '../../lib/i18n/locales';
import { messagesOf } from '../../lib/i18n/messages';
import { MiniappDetail } from './MiniappDetail';

const mockShop = {
  id: 'shop', name: 'Tiệm thử', owner: { name: 'Chủ', email: 'owner@example.com' }, phone: '0900000000',
  note: 'Hẹn gọi', status: 'new', publishedAt: '2026-12-05T16:30:07Z', assignee: null, version: '1:0',
  checks: { phone: true, address: false, items: false, sample: true, tabs: false, price: false, oa: true },
};
let mockPermissions = ['customers.read'];
jest.mock('next/navigation', () => ({ useParams: () => ({ id: 'shop' }) }));
jest.mock('../../lib/client', () => ({
  ...jest.requireActual('../../lib/client'),
  useSession: () => ({ me: { id: 'actor', permissions: mockPermissions } }),
  useData: () => ({ data: mockShop }),
}));

it.each(LOCALES)('chi tiết %s hiện đúng liên hệ, bản web, tự kiểm và chỉ người có quyền mới được sửa', (locale) => {
  const messages = messagesOf(locale);
  const render = () => renderToStaticMarkup(createElement(IntlProvider, {
    locale, messages, timeZone: 'Asia/Ho_Chi_Minh',
    children: createElement(MiniappDetail, { runtimeUrl: 'https://app.test/' }),
  }));
  mockPermissions = ['customers.read'];
  const html = render();
  for (const link of ['tel:0900000000', 'mailto:owner@example.com', 'https://app.test/?merchantId=shop', '/miniapps'])
    expect(html).toContain('href="' + link + '"');
  expect(html).toContain('23:30');
  expect(html).toContain('Hẹn gọi');
  expect(html).not.toContain('<textarea');
  expect(html).toContain(messages.miniapps.fix.address);
  expect(html).not.toContain(messages.miniapps.fix.phone);
  mockPermissions = ['customers.read', 'customers.support'];
  expect(render()).toContain('maxLength="2000"');
});
