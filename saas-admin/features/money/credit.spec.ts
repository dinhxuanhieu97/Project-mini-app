import { creditRequest, creditWarning } from './credit';
import { allowedPath } from '../../lib/bff';

it('giữ mã khi mất phản hồi, kể cả khi lần sau nhập sai mã xác thực', () => {
  const request = creditRequest();
  const first = request.id();
  request.failed();
  expect(request.id()).toBe(first);
  request.failed('INVALID_OTP');
  expect(request.id()).toBe(first);
  const rejected = creditRequest();
  const old = rejected.id();
  rejected.failed('CREDIT_DAY_LIMIT');
  expect(rejected.id()).not.toBe(old);
});

it('chặn cả cộng và trừ vượt mức, cho về 0 và giới hạn số gõ nhầm của Chủ nền tảng', () => {
  const limits = { once: 1000, day: 5000, usedToday: 4900, unlimited: false };
  for (const sign of [-1, 1]) {
    expect(creditWarning(sign * 100, 100, limits)).toBeNull();
    expect(creditWarning(sign * 101, 500, limits)).toBe('over');
    expect(creditWarning(sign * 1001, 2000, { ...limits, usedToday: 0 })).toBe('over');
  }
  expect(creditWarning(1, 0, { ...limits, once: 0 })).toBe('over');
  expect(creditWarning(-1, 0, limits)).toBe('insufficient');
  expect(creditWarning(0, 0, limits)).toBe('invalid');
  expect(creditWarning(1000000, 0, { ...limits, unlimited: true })).toBeNull();
  expect(creditWarning(1000001, 0, { ...limits, unlimited: true })).toBe('maximum');
});

it('chỉ chuyển đúng đường dẫn Credit và phương thức', () => {
  const shop = ['platform', 'shops', crypto.randomUUID()];
  for (const method of ['GET', 'PUT', 'POST', 'DELETE']) {
    expect(allowedPath(method, [...shop, 'ledger'])).toBe(method === 'GET');
    expect(allowedPath(method, [...shop, 'credit-adjustments'])).toBe(method === 'POST');
    expect(allowedPath(method, ['platform', 'credit-limits'])).toBe(['GET', 'PUT'].includes(method));
  }
});
