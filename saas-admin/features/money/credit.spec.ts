import { creditRequest, creditWarning } from './credit';
import { allowedPath } from '../../lib/bff';

it('giữ đúng giao dịch qua đóng mở, đổi shop, mất phản hồi và lỗi xác thực', async () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  const open = () => creditRequest('admin', 'shop', storage);
  const input = { category: 'OTHER', note: 'visible', reason: 'internal', password: 'secret', otp: 'otp-value' };
  const first = (await open().begin(-50, input, null))!;
  for (const value of [input.note, input.reason, input.password, input.otp]) expect([...data.values()].join()).not.toContain(value);
  expect(creditRequest('admin', 'other', storage).read()).toBeNull();
  expect(creditRequest('other', 'shop', storage).read()).toBeNull();
  open().failed(first.clientRef, false);
  for (const code of ['EXPIRED', 'INVALID_OTP', 'CREDIT_DAY_LIMIT', 'CREDIT_REF_CONFLICT']) {
    const retry = await open().begin(-50, { ...input, otp: 'new', note: ' visible ' }, open().read());
    expect(retry).toEqual(first);
    open().failed(first.clientRef, true, code);
  }
  expect(await open().begin(50, input, first)).toBeNull();
  expect(await open().begin(-50, { ...input, reason: 'changed' }, first)).toBeNull();
  expect(await open().begin(-50, input, null)).toBeNull();
  open().finish(first.clientRef);
  const next = (await open().begin(-50, input, null))!;
  expect(next.clientRef).not.toBe(first.clientRef);
  open().finish(first.clientRef);
  expect(open().read()).toEqual(next);
  open().failed(next.clientRef, false, 'CREDIT_DAY_LIMIT');
  expect(open().read()).toBeNull();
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
