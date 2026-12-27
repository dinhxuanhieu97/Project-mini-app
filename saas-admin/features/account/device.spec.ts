import { createFormat } from '../../lib/i18n/format';
import { confirmation } from '../../lib/rules';
import { readDevice } from './device';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) ';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ';

it.each([
  [MAC + 'Chrome/143.0.0.0 Safari/537.36', 'Chrome', 'macOS', false],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', 'Safari', 'macOS', false],
  [WIN + 'Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', 'Edge', 'Windows', false],
  [WIN + 'coc_coc_browser/130.0 Chrome/124.0.0.0 Safari/537.36', 'Coc Coc', 'Windows', false],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox', 'Linux', false],
  [IPHONE + 'Version/18.1 Mobile/15E148 Safari/604.1', 'Safari', 'iPhone', true],
  [IPHONE + 'CriOS/143.0.0.0 Mobile/15E148 Safari/604.1', 'Chrome', 'iPhone', true],
  [IPHONE + 'Mobile/15E148 Zalo iOS/600 ZaloTheme/light', 'Zalo', 'iPhone', true],
  [ANDROID + 'SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36', 'Samsung Internet', 'Android', true],
  ['node', undefined, undefined, false],
  ['', undefined, undefined, false],
  [null, undefined, undefined, false],
])('nhận ra thiết bị %#', (ua, browser, os, phone) => expect(readDevice(ua)).toEqual({ browser, os, phone }));

it('mốc hoạt động: gần thì không ghi phút, trong ngày đếm giờ, xa thì ghi ngày', () => {
  const at = new Date('2026-12-27T14:00:00Z');
  const f = createFormat('vi');
  expect(f.ago('2026-12-27T13:45:00Z', at)).toBeNull();
  expect(f.ago('2026-12-27T13:20:00Z', at)).toBe('1 giờ trước');
  expect(f.ago('2026-12-27T12:00:00Z', at)).toBe('2 giờ trước');
  expect(f.ago('2026-12-20T18:00:00Z', at)).toBe('21/12/2026');
  expect(createFormat('en').ago('2026-12-27T12:00:00Z', at)).toBe('2 hours ago');
  expect(createFormat('zh-CN').ago('2026-12-27T12:00:00Z', at)).toMatch(/^2\s?小时前$/);
});

it('thao tác trên tài khoản của mình không hỏi lý do', () => {
  expect(confirmation(1, true, 'own')).toEqual([]);
  expect(confirmation(3, true, 'own')).toEqual(['password', 'otp']);
  expect(confirmation(3, true)).toEqual(['reason', 'password', 'otp']);
});
