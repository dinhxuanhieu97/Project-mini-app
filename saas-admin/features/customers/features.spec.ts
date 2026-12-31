import { FEATURES } from '@saas/schema';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'use-intl';
import { LOCALES } from '../../lib/i18n/locales';
import { messagesOf } from '../../lib/i18n/messages';
import { Features } from './Features';

const mockFeatures = Object.fromEntries(Object.keys(FEATURES).map(key =>
  [key, { enabled: key !== 'members', source: 'plan', expiresAt: null }]));
jest.mock('../../lib/client', () => ({
  useSession: () => ({ me: { permissions: ['plans.grant'] } }),
  useData: () => ({ data: { features: mockFeatures, shops: [] } }),
}));

it.each(LOCALES)('%s mở Thành viên có ngày hết hạn cho khách và cửa hàng', locale => {
  const messages = messagesOf(locale);
  const t = messages.customers.features;
  for (const target of ['users', 'shops'] as const) {
    const props = { target, id: 'id', name: 'Luna' };
    const render = (children: React.ReactElement) => renderToStaticMarkup(createElement(IntlProvider, {
      locale, messages, timeZone: 'Asia/Ho_Chi_Minh', children,
    }));
    const title = t.enable + ' · ' + t.members;
    expect(render(createElement(Features, props))).toContain('aria-label="' + title + '"');
    // Mở sẵn hộp thoại khi vẽ trên máy chủ.
    function OpenDialog() {
      const state = jest.spyOn(React, 'useState').mockReturnValueOnce([{ key: 'members', enabled: true }, jest.fn()]);
      try { return Features(props); } finally { state.mockRestore(); }
    }
    const dialog = render(createElement(OpenDialog)).split('<dialog')[1]!;
    expect(dialog).toContain(title);
    expect(dialog).toContain(t.expiry);
    expect(dialog).toContain('name="expiresAt"');
  }
});
