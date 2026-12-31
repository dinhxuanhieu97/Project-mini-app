import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'use-intl';
import { LOCALES, type Locale } from '../../lib/i18n/locales';
import { messagesOf, translator } from '../../lib/i18n/messages';
import { SalesSettings } from './SalesSettings';
import { toDraft, type SalesSettingsData } from './sales-helpers';

let mockOtp: boolean;
jest.mock('../../lib/client', () => ({
  useSession: () => ({ me: { twoFactorEnabled: mockOtp } }),
  useData: () => ({}),
}));

const saved: SalesSettingsData = {
  version: 1,
  support: { hotline: '', zalo: '', email: '' },
  discount24: 10,
  features: [{ key: 'members', priceCredit: 600, visible: true }],
  addons: [{ key: 'branch-1', priceCredit: 499, months: 12, active: true }],
  freePlan: { products: 500, branches: 50, storageMb: 200, each: 200 },
};

function render(locale: Locale, twoFactorEnabled: boolean, freePlan: ReturnType<typeof toDraft>['freePlan']) {
  mockOtp = twoFactorEnabled;
  const draft = toDraft(saved);
  draft.support.hotline = '0912345678';
  draft.discount24 = '15';
  draft.addons[0]!.active = false;
  draft.freePlan = freePlan;
  // Vẽ sau khi tải xong và đã sửa cả bốn phần.
  function Editing() {
    const state = jest.spyOn(React, 'useState')
      .mockReturnValueOnce([saved, jest.fn()])
      .mockReturnValueOnce([draft, jest.fn()]);
    try { return SalesSettings(); } finally { state.mockRestore(); }
  }
  return renderToStaticMarkup(createElement(IntlProvider, {
    locale, messages: messagesOf(locale), timeZone: 'Asia/Ho_Chi_Minh', children: createElement(Editing),
  }));
}

it.each(LOCALES)('%s yêu cầu bật 2 lớp trước khi lưu cả bốn phần', locale => {
  const { sales, banks } = messagesOf(locale);
  const free = { ...toDraft(saved).freePlan, products: '100' };
  const locked = render(locale, false, free);
  expect(locked).toContain(sales.needOtp);
  expect(locked).toContain('href="/account"');
  expect(locked).toContain(banks.setup);
  expect(locked.match(/<button[^>]* disabled/g)).toHaveLength(4);
  const ready = render(locale, true, free);
  expect(ready).not.toContain(sales.needOtp);
  expect(ready.match(/<button[^>]*>/g)).toHaveLength(4);
  expect(ready).not.toMatch(/<button[^>]* disabled/);
});

it.each(LOCALES)('%s báo đúng mức tối thiểu cạnh ô sai và chỉ khóa lưu gói Miễn phí', locale => {
  const t = translator(locale);
  const free = { products: '10', branches: '1', storageMb: '2', each: '10' };
  const ready = render(locale, true, free);
  expect(ready).not.toMatch(/<button[^>]* disabled|aria-invalid="true"/);
  for (const [field, value] of Object.entries(free)) {
    const min = Number(value);
    const html = render(locale, true, { ...free, [field]: String(min - 1) });
    const id = `free-plan-${field}-error`;
    const input = html.match(/<input[^>]*aria-invalid="true"[^>]*>/g);
    expect(input).toHaveLength(1);
    expect(input![0]).toContain(`min="${min}"`);
    expect(input![0]).toContain(`value="${min - 1}"`);
    expect(input![0]).toContain(`aria-describedby="${id}"`);
    expect(html.split(`id="${id}"`)[1]?.split('</p>')[0]).toContain(t('sales.freePlan.invalid', { min }));
    const buttons = html.match(/<button[^>]*>/g)!;
    expect(buttons.map(button => button.includes('disabled'))).toEqual([false, false, false, true]);
  }
});
