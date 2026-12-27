import { allowedPath, clientIp, createRefresher, forward, sameOrigin } from './bff';
import { buildCsp } from './csp';
import { randomUUID } from 'node:crypto';
const apiUrl = 'https://api.test',
  id = randomUUID();
it('chỉ chuyển đúng các đường nội bộ đã khai, tách đăng nhập và đăng xuất', () => {
  for (const [method, paths] of Object.entries({
    GET: ['me', 'account/sessions', 'topups', 'invoices', 'invoices/summary', 'wallets/NAP0123456789', 'staff', 'security', 'audit'],
    POST: [
      'account/password',
      'account/sessions/revoke-others',
      'account/sessions/' + id + '/revoke',
      'account/2fa/setup',
      'account/2fa/enable',
      'account/2fa/disable',
      'account/2fa/recovery-codes',
      'staff',
      'staff/' + id + '/remove',
      'topups/' + id + '/assign',
      'topups/' + id + '/close',
      'invoices/' + id + '/issue',
      'invoices/' + id + '/revise',
    ],
    PUT: ['security', 'account'],
  }))
    for (const path of paths) expect(allowedPath(method, ['platform', ...path.split('/')])).toBe(true);
  for (const path of [
    'manage',
    'auth/refresh',
    'platform/auth/login',
    'platform/AUTH/LOGIN',
    'platform/auth/logout',
    'platform/../me',
    'platform/%2e',
    'platform/staff/x/remove',
    'platform/staff/role',
    'platform/account',
    'platform/account/sessions',
    'platform/account/sessions/x/revoke',
    'platform/account/2fa',
    'platform/account/password/x',
    'platform/security',
  ])
    expect(allowedPath('POST', path.split('/'))).toBe(false);
  expect(allowedPath('GET', ['platform', 'invoices/summary'])).toBe(false);
});
it('kiểm cả giao thức, cổng và IP cuối', () => {
  for (const origin of [null, 'null', 'http://admin.test', 'https://admin.test:3400', 'https://other.test'])
    expect(sameOrigin('POST', origin, 'https://admin.test')).toBe(false);
  expect(sameOrigin('PUT', 'https://admin.test', 'https://admin.test')).toBe(true);
  expect(clientIp('1.2.3.4, ::1')).toBe('::1');
  expect(clientIp('::1, bad!')).toBeNull();
});
it('CSP nonce riêng, chặn nhúng và eval', () => {
  const csp = buildCsp(id, false);
  expect(csp).toContain("'nonce-" + id + "'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain('unsafe-eval');
});
it('chỉ thử lại khi guard từ chối phiên, sai mật khẩu không gửi lại lệnh ghi', async () => {
  const refresh = jest.fn();
  const fetchFn = jest.fn(async () => Response.json({ code: 'INVALID_CREDENTIALS' }, { status: 401 }));
  const r = await forward(
    { apiUrl, refresh, fetchFn },
    { method: 'POST', path: 'platform/staff', accessToken: randomUUID(), refreshToken: randomUUID() },
  );
  expect(r.status).toBe(401);
  expect(refresh).not.toHaveBeenCalled();
  expect(r.clear).toBeFalsy();
});
it('gộp refresh, chuyển IP, không trả dữ liệu phiên cho trình duyệt', async () => {
  const pair = { accessToken: randomUUID(), refreshToken: randomUUID(), expiresIn: 900 };
  const auth = jest.fn(async () => Response.json(pair));
  const refresh = createRefresher(apiUrl, auth);
  const fetchFn = jest.fn(async () => Response.json({ ok: true }));
  const input = { path: 'platform/me', method: 'GET', refreshToken: randomUUID(), clientIp: '::1' };
  const results = await Promise.all([1, 2, 3].map(() => forward({ apiUrl, refresh, fetchFn }, input)));
  expect(auth).toHaveBeenCalledTimes(1);
  expect(fetchFn).toHaveBeenCalledWith(
    apiUrl + '/v1/platform/me',
    expect.objectContaining({ headers: expect.objectContaining({ 'x-forwarded-for': '::1' }) }),
  );
  expect(JSON.parse(new TextDecoder().decode(results[0]!.body!))).toEqual({ ok: true });
});
it('lỗi mạng giữ cookie, phiên vô hiệu thì xóa', async () => {
  const input = { path: 'platform/me', method: 'GET', refreshToken: randomUUID() };
  const retry = await forward(
    {
      apiUrl,
      refresh: async () => {
        throw Error();
      },
    },
    input,
  );
  expect(retry.status).toBe(502);
  expect(retry.clear).toBeFalsy();
  expect((await forward({ apiUrl, refresh: async () => null }, input)).clear).toBe(true);
});
it('làm mới xong mà lệnh sau lỗi mạng vẫn trả token mới để ghi cookie', async () => {
  const pair = { accessToken: randomUUID(), refreshToken: randomUUID(), expiresIn: 900 };
  const r = await forward(
    { apiUrl, refresh: async () => pair, fetchFn: jest.fn(async () => Promise.reject(new Error())) },
    { path: 'platform/me', method: 'GET', refreshToken: randomUUID() },
  );
  expect(r.status).toBe(502);
  expect(r.tokens).toEqual(pair);
});

it.each(['vi', 'en', 'zh-CN'] as const)('proxy, làm mới, thử lại và đăng xuất đều gửi %s', async (locale) => {
  const seen: (string | null)[] = [];
  const fetchFn: typeof fetch = async (url, init) => {
    seen.push(new Headers(init?.headers).get('x-locale'));
    if (String(url).endsWith('refresh')) return Response.json({ accessToken: randomUUID(), refreshToken: randomUUID() });
    return seen.length === 1 ? Response.json({ code: 'UNAUTHENTICATED' }, { status: 401 }) : Response.json({ ok: true });
  };
  const deps = { apiUrl, fetchFn, refresh: createRefresher(apiUrl, fetchFn) };
  const input = { locale, accessToken: randomUUID(), refreshToken: randomUUID() };
  await forward(deps, { ...input, method: 'GET', path: 'platform/me' });
  await forward(deps, { ...input, method: 'POST', path: 'platform/auth/logout' });
  expect(seen).toEqual([locale, locale, locale, locale]);
});
