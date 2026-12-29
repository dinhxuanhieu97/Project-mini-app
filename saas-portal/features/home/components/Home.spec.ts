import { createElement } from 'react';
import { createFormat } from '../../../lib/i18n/format';
import { LOCALES } from '../../../lib/i18n/locales';
import { messagesOf, translator } from '../../../lib/i18n/messages';
import { renderText } from '../../../lib/i18n/testing';
import { publicLinks, registerUrl } from '../../../lib/public-links';
import { creditToVnd } from '../../wallet/lib/wallet';
import { addonMonths, addonPlans } from '../lib/home';
import { Home } from './Home';
import { HomePlans } from './HomePlans';

// Jest không có bộ nạp ảnh của Next. Lần vẽ đầu chỉ cần ảnh ở giữa.
jest.mock('./shots', () => ({ shots: { spa: { src: '/mau-spa.webp', width: 400, height: 811 } } }));

it.each(LOCALES)('trang chủ %s có một tiêu đề chính, bốn câu hỏi và chỉ tải ảnh đầu', (locale) => {
  const html = renderText(createElement(Home, { locale, links: publicLinks(null) }), locale);
  expect(html.match(/<h1>/g)).toHaveLength(1);
  expect(html).toContain('id="tinh-nang"');
  expect(html.match(/<details>/g)).toHaveLength(4);
  expect(html.match(/<img /g)).toHaveLength(1);
  expect(html).toContain('fetchPriority="high"');
  expect(html).toContain(messagesOf(locale).templates.catalog.spa.name);
  expect(html).not.toContain('href="/faq"');
  expect(html).toContain('id="plans-title"');
  expect(html).not.toContain('/bang-gia');
});

it.each(LOCALES)('bảng giá %s có gói miễn phí, đúng giá từng món và hai liên kết chi tiết', (locale) => {
  const pricing = 'https://example.com/bang-gia';
  const html = renderText(createElement(HomePlans, { locale, pricing }), locale);
  const { home, entitlements } = messagesOf(locale);
  const format = createFormat(locale);
  const t = translator(locale, 'home');
  expect(html.match(/<article /g)).toHaveLength(3);
  expect(html).toMatch(/<span class="lp-brush">[^<]+<svg/);
  expect(html).toContain(`<h3>${home.plan.free.title}</h3>`);
  expect(html).toContain(`href="${registerUrl}">${home.register}`);
  const links = [...html.matchAll(/href="([^"]+)">([^<]+)/g)];
  expect(links.filter(([, href, label]) => href === pricing && label === home.plan.details)).toHaveLength(2);
  const withoutPricing = renderText(createElement(HomePlans, { locale, pricing: '' }), locale);
  expect(withoutPricing).not.toContain(home.plan.details);
  expect(withoutPricing).toContain(`href="${registerUrl}"`);
  expect(html).toContain(t('plan.note', { n: addonMonths }));
  for (const items of Object.values(addonPlans)) {
    const price = creditToVnd(Math.min(...items.map(([, credit]) => credit)), format);
    expect(html).toContain(home.plan.price.replace('{price}', price));
    for (const [key, credit] of items) {
      expect(html).toContain(`<span>${entitlements.addon[key]}</span><strong>${creditToVnd(credit, format)}</strong>`);
    }
  }
});
