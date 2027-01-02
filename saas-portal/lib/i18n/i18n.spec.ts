import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COMING_SOON } from '../../features/coming-soon/lib/catalog';
import { setPage, browserT } from './browser';
import { localeAfterSignIn, localeFromLink, LOCALES, localeCookie, openLocales, pickLocale, type Locale } from './locales';
import { RAW, messagesOf, translator } from './messages';

const PORTAL = join(__dirname, '../..');

/**
 * Ngôn ngữ đã mở hoặc sắp mở: thiếu khóa thì test đỏ. Bỏ một ngôn ngữ khỏi đây nếu chưa kịp dịch màn mới;
 * lúc chạy khóa thiếu dùng câu tiếng Việt.
 */
const COMPLETE: Locale[] = ['vi', 'en', 'zh-CN'];
/** Nơi đã chuyển hết chữ sang `messages/`. Chuyển xong một feature thì thêm vào, không bớt đi. */
const CONVERTED = [
  'components',
  'lib',
  'app/api',
  'app/layout.tsx',
  'app/(admin)/account',
  'app/login',
  'app/trang-chu',
  'features/home',
  'app/invite',
  'app/forgot-password',
  'app/reset-password',
  'app/verify-email',
  'features/auth',
  'features/minichat',
  'app/(admin)/minichat',
  'features/members',
  'features/setup',
  'app/(admin)/page.tsx',
  'app/(admin)/orders',
  'app/(admin)/bookings',
  'app/(admin)/customers',
  'app/(admin)/payments',
  'app/(admin)/alerts',
  'features/overview',
  'features/orders',
  'features/bookings',
  'features/customers',
  'features/payments',
  'features/alerts',
  'app/(admin)/builder',
  'app/kho-mau',
  'features/builder',
  'features/templates',
  'app/(admin)/[feature]',
  'app/(admin)/addons',
  'app/(admin)/content',
  'app/(admin)/dossiers',
  'app/(admin)/feedback',
  'app/(admin)/profile',
  'app/(admin)/usage',
  'app/(admin)/vouchers',
  'app/(admin)/wallet',
  'features/coming-soon',
  'features/content',
  'features/dossiers',
  'features/entitlements',
  'features/feedback',
  'features/profile',
  'features/vouchers',
  'features/wallet',
];

const flat = (tree: object, prefix = ''): Record<string, string> =>
  Object.assign({}, ...Object.entries(tree).map(([k, v]) => (typeof v === 'string' ? { [prefix + k]: v } : flat(v, `${prefix}${k}.`))));

/** Tham số `{n…}` và thẻ `<b>` của một câu, bỏ phần chữ bên trong `plural`. */
const slots = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)(?=[,}])/g)].map((m) => `{${m[1]}}`).concat([...text.matchAll(/<(\w+)>/g)].map((m) => `<${m[1]}>`)))].sort();

const files = (path: string): string[] =>
  statSync(join(PORTAL, path)).isDirectory()
    ? readdirSync(join(PORTAL, path)).flatMap((n) => files(`${path}/${n}`))
    : /\.tsx?$/.test(path) && !/\.spec\.tsx?$/.test(path) ? [path] : [];
/** Mã đã bỏ chú thích, giữ số dòng. */
const code = (path: string) =>
  readFileSync(join(PORTAL, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|\s)\/\/[^\n]*/g, '$1');
const lines = (paths: string[], bad: RegExp) => paths.flatMap((p) => code(p).split('\n').flatMap((l, i) => (bad.test(l) ? [`${p}:${i + 1}: ${l.trim()}`] : [])));

describe('bộ chữ của Portal', () => {
  it('bản tiếng Anh dùng một cách viết: chính tả Mỹ, dấu nháy cong, một tên cho mỗi thứ', () => {
    const wrong = /colour|cancelled|enquir|\bany more\b|navigation bar|for good\b|login password|2-step|\w'\w|"/i;
    const en = Object.entries(flat(RAW.en)).filter(([, text]) => wrong.test(text));
    expect(en).toEqual([]);
  });

  const vi = flat(RAW.vi);

  it.each(LOCALES)('%s không có khóa thừa; ngôn ngữ đã khai là đủ thì không thiếu', (locale) => {
    const own = flat(RAW[locale]);
    expect(Object.keys(own).filter((k) => !(k in vi))).toEqual([]);
    if (COMPLETE.includes(locale)) expect(Object.keys(vi).filter((k) => !own[k])).toEqual([]);
  });

  it.each(LOCALES)('%s dùng đúng tham số và thẻ của câu tiếng Việt', (locale) => {
    const own = flat(RAW[locale]);
    expect(Object.keys(own).filter((k) => String(slots(own[k]!)) !== String(slots(vi[k]!)))).toEqual([]);
  });

  it.each(LOCALES)('%s: mọi câu đọc được, không lỗi cú pháp', (locale) => {
    for (const key of Object.keys(vi)) {
      const [ns, ...rest] = key.split('.');
      // Theo từng câu: một tên vừa là tham số vừa là thẻ trong cùng câu thì câu đó hỏng thật.
      const args = Object.fromEntries([...vi[key]!.matchAll(/\{(\w+)/g)].map((m) => [m[1]!, 2]));
      const tags = Object.fromEntries([...vi[key]!.matchAll(/<(\w+)>/g)].map((m) => [m[1]!, (c: string) => c]));
      const text = translator(locale, ns as 'common').markup(rest.join('.') as 'retry', { ...args, ...tags } as never);
      expect(text).not.toContain(key);
      expect(text).not.toMatch(/[{}<>]/);
    }
  });

  it('khóa chưa dịch thì dùng câu tiếng Việt', () => {
    expect(Object.keys(flat(messagesOf('en')))).toEqual(Object.keys(vi));
  });

  it('số nhiều tiếng Anh', () => {
    const t = translator('en', 'shell');
    expect([t('waiting.orders', { n: 1 }), t('waiting.orders', { n: 1200 })]).toEqual(['1 order to confirm', '1,200 orders to confirm']);
  });

  it('menu có tên của mọi trang sắp ra mắt', () => {
    expect(Object.keys(messagesOf('vi').shell.soon)).toEqual(COMING_SOON.map((p) => p.slug));
  });
});

describe('chọn ngôn ngữ', () => {
  it('mặc định chỉ mở tiếng Việt; tên lạ bị bỏ qua', () => {
    expect(openLocales(undefined)).toEqual(['vi']);
    expect(openLocales('en, xx')).toEqual(['vi', 'en']);
    expect(openLocales('zh-CN,en,vi')).toEqual(['vi', 'en', 'zh-CN']);
  });

  it('chỉ theo lựa chọn đã lưu, và chỉ khi ngôn ngữ đó đang mở', () => {
    expect(pickLocale('en', ['vi', 'en'])).toBe('en');
    expect(pickLocale('zh-CN', ['vi', 'en'])).toBe('vi');
    expect(pickLocale(undefined, ['vi', 'en'])).toBe('vi');
    expect(pickLocale('../etc', ['vi', 'en'])).toBe('vi');
  });

  it('cookie giữ một năm, chỉ gửi qua HTTPS khi trang là HTTPS', () => {
    expect(localeCookie('en', true)).toBe('portal.locale=en; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
    expect(localeCookie('en', false)).not.toContain('Secure');
  });

  it('máy chủ không giữ ngôn ngữ của ai: request này không lây sang request khác', () => {
    setPage('en', messagesOf('en'));
    expect(browserT('common')('retry')).not.toBe('Try again');
  });
});

describe('chốt chặn trong mã', () => {
  it('nơi đã chuyển không còn chữ tiếng Việt viết thẳng', () => {
    // Lỗi cấu hình máy chủ chỉ người vận hành đọc; tên ngôn ngữ viết bằng chính tiếng đó.
    // Chữ của Mini App (ghi vào cấu hình shop, nằm trong khung xem trước) luôn là tiếng Việt; `schema-text` tra theo câu gốc, `fold` bỏ dấu.
    // File mẫu CSV: API đọc tên cột tiếng Việt. `(đ|…)` là đơn vị tiền người dùng gõ.
    const skip = /\\r\\n'( \+|;)$|\((đ\|vnđ|đ\|d)\|vnd\)|^lib\/(env-check|refresh-lock|i18n\/locales)\.ts:|^features\/builder\/lib\/(shop-text|page-names|sample-data|schema-text|fold)\.ts:|useShop phải nằm trong Shell|new UpstreamError\(/;
    expect(lines(CONVERTED.flatMap(files), /(?!×)[À-ỹđĐ]/).filter((l) => !skip.test(l) && !/^lib\/i18n\/format\.ts:.*\)}đ`/.test(l))).toEqual([]);
  });

  it('ngày giờ chỉ định dạng ở lib/i18n/format.ts, nơi luôn đặt giờ Việt Nam (S377)', () => {
    const all = ['app', 'components', 'features', 'lib'].flatMap(files).filter((p) => p !== 'lib/i18n/format.ts');
    const found = lines(all, /toLocale(Date|Time)String\(|new Date\(.*\)\.toLocaleString\(|Intl\.DateTimeFormat\(/);
    expect(found).toEqual([]);
  });
});

describe('ngôn ngữ gửi kèm liên kết từ trang giới thiệu (S567)', () => {
  const open = ['vi', 'en'] as const;
  it('nhớ ngôn ngữ đang mở, bỏ tham số, giữ các tham số khác', () => {
    expect(localeFromLink('?che-do=dang-ky&ngon-ngu=en', open)).toEqual({ search: '?che-do=dang-ky', locale: 'en' });
    expect(localeFromLink('?ngon-ngu=vi', open)).toEqual({ search: '', locale: 'vi' });
  });

  it('ngôn ngữ chưa mở hoặc lạ: vẫn dọn địa chỉ nhưng không đổi ngôn ngữ', () => {
    expect(localeFromLink('?ngon-ngu=zh-CN', open)).toEqual({ search: '' });
    expect(localeFromLink('?ngon-ngu=../x&ngon-ngu=en', open)).toEqual({ search: '' });
  });

  it('không có tham số thì bỏ qua, không chuyển hướng vòng', () => {
    expect(localeFromLink('', open)).toBeNull();
    expect(localeFromLink('?che-do=dang-ky', open)).toBeNull();
  });
});

describe('ngôn ngữ sau khi đăng nhập', () => {
  const open = ['vi', 'en', 'zh-CN'] as const;
  it('lựa chọn trên máy thắng và được lưu vào tài khoản; máy chưa chọn thì theo tài khoản', () => {
    expect(localeAfterSignIn('en', 'vi', open)).toEqual({ account: 'en' });
    expect(localeAfterSignIn('vi', 'en', open)).toEqual({ account: 'vi' });
    expect(localeAfterSignIn('en', 'en', open)).toEqual({});
    expect(localeAfterSignIn(undefined, 'zh-CN', open)).toEqual({ cookie: 'zh-CN' });
    expect(localeAfterSignIn(undefined, 'vi', open)).toEqual({});
  });

  it('ngôn ngữ chưa mở, giá trị lạ, API cũ chưa trả ngôn ngữ: không ghi gì', () => {
    expect(localeAfterSignIn('en', 'vi', ['vi'])).toEqual({});
    expect(localeAfterSignIn(undefined, 'en', ['vi'])).toEqual({});
    expect(localeAfterSignIn('fr', 'vi', open)).toEqual({});
    expect(localeAfterSignIn('en', undefined, open)).toEqual({});
  });
});
