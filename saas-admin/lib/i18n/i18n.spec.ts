import { actionName, auditValue } from '../../features/team/audit-text';
import { createFormat } from './format';
import { LOCALES, localeCookie, localeAfterSignIn, pickLocale } from './locales';
import { messagesOf, translator } from './messages';

const flat = (tree: object, prefix = ''): Record<string, string> =>
  Object.assign(
    {},
    ...Object.entries(tree).map(([k, v]) => (typeof v === 'string' ? { [prefix + k]: v } : flat(v, prefix + k + '.'))),
  );
const slots = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)(?=[,}])|<(\w+)>/g)].map((m) => m[1] ?? '<' + m[2]))].sort();

it.each(LOCALES)('%s đủ khóa, khớp tham số và đọc được mọi câu ICU', (locale) => {
  const base = flat(messagesOf('vi'));
  const own = flat(messagesOf(locale));
  expect(Object.keys(own).sort()).toEqual(Object.keys(base).sort());
  for (const [key, sentence] of Object.entries(own)) {
    expect(sentence.trim()).toBeTruthy();
    expect([key, slots(sentence)]).toEqual([key, slots(base[key]!)]);
    const args = Object.fromEntries(slots(sentence).map((s) => (s!.startsWith('<') ? [s!.slice(1), (x: string) => x] : [s, 2])));
    const rendered = translator(locale).markup(key as 'common.retry', args);
    expect(rendered).not.toContain(key);
    expect(rendered).not.toMatch(/[{}<>]/);
    if (locale !== 'vi' && !key.startsWith('common.languages.')) expect(sentence.replace(/(?<=\d)đ/g, '')).not.toMatch(/[À-ỹ]/);
    if (locale === 'en') expect(sentence).not.toMatch(/colour|cancelled|login password|2-step|\w'\w|\bclick\b/i);
  }
});

it('chỉ dùng cookie Admin hợp lệ, mặc định tiếng Việt', () => {
  expect(LOCALES).toEqual(['vi', 'en', 'zh-CN']);
  expect([undefined, 'EN', 'zh', '../en', 'vi', 'en', 'zh-CN'].map(pickLocale)).toEqual([
    'vi',
    'vi',
    'vi',
    'vi',
    'vi',
    'en',
    'zh-CN',
  ]);
  expect(localeCookie('en', true)).toBe('admin.locale=en; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
  expect(localeCookie('vi', false)).not.toContain('Secure');
  expect(localeAfterSignIn('vi', 'en')).toBe('vi');
  expect(localeAfterSignIn('en', 'zh-CN')).toBe('en');
  expect(localeAfterSignIn(undefined, 'zh-CN')).toBe('zh-CN');
  expect(localeAfterSignIn(undefined, 'xx')).toBe('vi');
  expect(localeAfterSignIn('xx', 'en')).toBe('vi');
});

it('giờ Việt Nam, ngày trước tháng ở bản Anh và không đổi tiền', () => {
  const stamp = '2026-12-05T16:30:07Z';
  expect(createFormat('vi').time(stamp)).toBe('23:30 05/12/2026');
  expect(createFormat('en').time(stamp)).toContain('05/12/2026');
  for (const locale of LOCALES) expect(createFormat(locale).time(stamp)).toContain('23:30');
  expect(LOCALES.map((l) => createFormat(l).vnd(1200000))).toEqual(['1.200.000đ', '1,200,000đ', '1,200,000đ']);
});

it('mã nhật ký lạ giữ nguyên, không dịch dữ liệu trùng tên khóa', () => {
  const t = translator('en');
  expect(actionName(t, 'auth.login')).toBe('Sign in');
  expect(actionName(t, 'future.change')).toBe('future.change');
  expect(actionName(t, 'constructor')).toBe('constructor');
  expect(auditValue(t, 'role', 'ADMIN')).toBe('Admin');
  expect(auditValue(t, 'series', 'ADMIN')).toBe('ADMIN');
  expect(auditValue(t, 'require2fa', false)).toBe('Off');
});
it.each(LOCALES)('A2 %s có tên thao tác', (locale) => {
  for (const action of ['miniapp.support','user.delete','user.lock','user.unlock','user.reset_2fa','user.revoke_sessions','user.send_password_reset','user.resend_verification','shop.suspend','shop.resume'])
    expect(actionName(translator(locale),action)).not.toBe(action);
});
