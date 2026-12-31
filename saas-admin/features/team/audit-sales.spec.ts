import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'use-intl';
import { LOCALES } from '../../lib/i18n/locales';
import { messagesOf, translator } from '../../lib/i18n/messages';
import { AuditChanges } from './Audit';
import { actionName, targetName } from './audit-text';

it.each(LOCALES)('%s nhật ký chỉ hiện thay đổi của phần đã lưu', locale => {
  const messages = messagesOf(locale);
  const { sales, audit } = messages;
  const t = translator(locale);
  const before = {
    version: 1,
    support: { hotline: '', zalo: '', email: 'same@example.com' },
    discount24: 10,
    features: [{ key: 'members', priceCredit: 600, visible: true }],
    addons: [{ key: 'branch-1', priceCredit: 499, months: 12, active: true }],
    freePlan: { products: 500, branches: 50, storageMb: 200, each: 200 },
  };
  const after = {
    version: 2,
    support: { ...before.support, hotline: '0912345678' },
    discount24: 15,
    features: [{ key: 'members', priceCredit: 800, visible: false }],
    addons: [{ key: 'branch-1', priceCredit: 599, months: 12, active: false }],
    freePlan: { ...before.freePlan, products: 100 },
  };
  for (const [action, name, target, label, oldValues, newValues, count] of [
    ['sales.support', audit.salesSupport, sales.support.title, sales.support.hotline,
      [sales.emptyValue], ['0912345678'], 1],
    ['sales.features', audit.salesFeatures, sales.features.title, sales.features.names.members,
      ['10%', '600 Credit', sales.features.shown], ['15%', '800 Credit', sales.features.hidden], 3],
    ['sales.addons', audit.salesAddons, sales.addons.title, t('sales.addons.branchName', { count: 1 }),
      ['499 Credit', sales.addons.selling], ['599 Credit', sales.addons.stopped], 2],
    ['sales.free-plan', audit.salesFreePlan, sales.freePlan.title, sales.freePlan.products,
      ['500'], ['100'], 1],
  ] as const) {
    expect(actionName(t, action)).toBe(name);
    expect(targetName(t, action, action.slice(6))).toBe(target);
    const html = renderToStaticMarkup(createElement(IntlProvider, {
      locale, messages, timeZone: 'Asia/Ho_Chi_Minh', children: createElement(AuditChanges, { action, before, after }),
    }));
    expect(html).not.toMatch(/version|same@example|\[object Object\]|[{}]/);
    const [prev, next] = html.split(`<strong>${audit.after}</strong>`);
    for (const side of [prev!, next!]) {
      expect(side).toContain(label);
      expect(side.match(/<p>/g)).toHaveLength(count);
    }
    for (const text of oldValues) expect(prev).toContain(text);
    for (const text of newValues) expect(next).toContain(text);
  }
});
