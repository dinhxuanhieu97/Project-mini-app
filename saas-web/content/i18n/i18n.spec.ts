import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sitemap from '../../app/sitemap';
import { addonPlan } from '../home';
import { homeMetadata, siteMetadata } from '../metadata';
import { addonCatalog, vnd } from '../pricing';
import { wideShot } from '../shot-url';
import { site } from '../site';
import { videoPath } from '../video-steps';
import { dictionary } from './index';
import { fill } from './fill';
import { homePath, LOCALES, openLocales, webLocales } from './locales';
import { vi } from './vi';

/** Giữ khóa, thứ tự phần tử và tham số, bỏ phần chữ đã dịch. */
function shape(value: unknown): unknown {
  if (typeof value === 'string') return { slots: (value.match(/\{\w+\}/g) ?? []).sort() };
  if (Array.isArray(value)) return value.map(shape);
  if (!value || typeof value !== 'object') throw new Error(`Giá trị lạ trong bộ chữ: ${String(value)}`);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]));
}

function strings(value: unknown): string[] {
  return typeof value === 'string' ? [value] : Object.values(value as object).flatMap(strings);
}

// Tên trong cả hai bản Portal hiện không cần ngoại lệ.
const properNames: readonly string[] = [];
const vietnamese = /đ|[aeiouy][\u0300-\u0303\u0306\u0309\u031b\u0323]/iu;

describe('bản dịch trang chủ', () => {
  it.each(['en', 'zh-CN'] as const)('%s khớp từng ngành, tên và tóm tắt trong Kho mẫu Portal', (locale) => {
    const file = join(__dirname, '../../../saas-portal/messages', locale, 'templates.json');
    const { industry, catalog } = JSON.parse(readFileSync(file, 'utf8'));
    const { 'spa-salon': spa, 'f-b': fnb, ...others } = industry;
    const { industries, cards } = dictionary(locale).templates;
    expect(industries).toStrictEqual({ spa, fnb, ...others });
    expect(cards).toStrictEqual(catalog);
  });

  it.each(['en', 'zh-CN'] as const)('%s không còn chữ có dấu tiếng Việt', (locale) => {
    const bad = strings(dictionary(locale)).filter((s) => {
      const text = properNames.reduce((rest, name) => rest.replaceAll(name, ''), s);
      return vietnamese.test(text.normalize('NFD'));
    });
    expect(bad).toEqual([]);
  });

  it('tiếng Anh không dùng dấu nháy thẳng', () => {
    expect(strings(dictionary('en')).filter((s) => /['"]/.test(s))).toEqual([]);
  });

  it.each(['en', 'zh-CN'] as const)('%s khớp tên gói mua thêm của Portal, kể cả một chi nhánh', (locale) => {
    const file = join(__dirname, '../../../saas-portal/messages', locale, 'entitlements.json');
    const { addon } = JSON.parse(readFileSync(file, 'utf8'));
    for (const item of addonCatalog) {
      const kind = item.key.startsWith('storage-') ? 'storage' : 'branch';
      const plan = addonPlan(kind, dictionary(locale).plans, locale, [item]);
      expect(plan.items[0]!.name).toBe(addon[item.key]);
    }
  });
});

describe('bộ chữ trang chủ', () => {
  it.each(LOCALES)('%s đủ khóa, đúng độ dài từng mảng và tham số từng câu', (locale) => {
    const own = dictionary(locale);
    expect(shape(own)).toStrictEqual(shape(vi));
    expect(JSON.parse(JSON.stringify(own))).toStrictEqual(own);
  });

  it('thay số và tên, kể cả số 0 và tên có ký tự đặc biệt', () => {
    expect(fill('{name}: {n} / {n}', { name: '$&', n: 0 })).toBe('$&: 0 / 0');
  });

  it('giá theo ngôn ngữ', () => {
    expect(LOCALES.map((l) => vnd(299, l))).toEqual(['299.000đ', '299,000 VND', '299,000 越南盾']);
  });

  it('không viết thẳng chữ tiếng Việt trong các thành phần trang chủ', () => {
    const root = join(__dirname, '../..');
    const components = readdirSync(join(root, 'components')).filter((file) =>
      /^(Home\w+|Header|Footer|FaqList|SiteShell|BackToTop|Brand|Brush|Icon|VoiceSlider|LocalePicker|LocaleFlag)\.tsx$/.test(file));
    const paths = [...components.map((f) => `components/${f}`), ...['(vi)', '[locale]'].flatMap((dir) => [`app/${dir}/layout.tsx`, `app/${dir}/page.tsx`])];
    const bad = paths.flatMap((path) => {
      const code = readFileSync(join(root, path), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/(^|\s)\/\/[^\n]*/g, '$1');
      return code.split('\n').flatMap((line, i) => /(?!×)[À-ỹđĐ]/.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : []);
    });
    expect(bad).toEqual([]);
  });
});

describe('ngôn ngữ đã mở', () => {
  it('luôn có tiếng Việt, bỏ tên lạ và tên trùng, giữ thứ tự', () => {
    expect(openLocales(undefined, false)).toEqual(['vi']);
    expect(openLocales('  ', false)).toEqual(['vi']);
    expect(openLocales('en, xx,en')).toEqual(['vi', 'en']);
    expect(openLocales('zh-CN, en, vi')).toEqual(LOCALES);
    expect(openLocales('zh-CN', true)).toEqual(['vi', 'zh-CN']);
    expect(openLocales(undefined, true)).toEqual(LOCALES);
    expect(openLocales(' ', true)).toEqual(LOCALES);
  });

  it('địa chỉ trang chủ, video và ảnh quản trị', () => {
    expect(LOCALES.map(homePath)).toEqual(['/', '/en', '/zh-CN']);
    expect(LOCALES.map(videoPath)).toEqual(['/video/tao-cua-hang', '/video/tao-cua-hang-en', '/video/tao-cua-hang-zh-CN']);
    expect(LOCALES.map((l) => wideShot('orders', l).split('?')[0])).toEqual([
      '/shots/orders-wide.jpg', '/shots/orders-wide-en.jpg', '/shots/orders-wide-zh-CN.jpg',
    ]);
  });

  it.each(LOCALES)('%s chỉ vào sitemap và liên kết bản dịch khi đã mở', (locale) => {
    const url = site.url + (locale === 'vi' ? '' : homePath(locale));
    expect(sitemap().filter((entry) => entry.url === url)).toHaveLength(webLocales.includes(locale) ? 1 : 0);
    const { alternates } = homeMetadata(locale);
    expect(alternates?.canonical).toBe(homePath(locale));
    const languages = webLocales.length > 1 && webLocales.includes(locale)
      ? Object.fromEntries([...webLocales.map((l) => [l, homePath(l)]), ['x-default', '/']])
      : undefined;
    expect(alternates?.languages).toEqual(languages);
    expect(siteMetadata(locale).alternates?.languages).toBeUndefined();
  });
});
