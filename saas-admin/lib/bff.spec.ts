import { allowedPath, clientIp, createRefresher, forward, sameOrigin } from './bff';
import { buildCsp } from './csp';
import { randomUUID } from 'node:crypto';
const apiUrl = 'https://api.test',
  id = randomUUID();
it('chỉ chuyển đúng các đường nội bộ đã khai, tách đăng nhập và đăng xuất', () => {
  for (const [method, paths] of Object.entries({
    GET: ['bank-accounts', 'me', 'account/sessions', 'topups', 'invoices', 'invoices/summary', 'wallets/NAP0123456789', 'staff', 'security', 'audit'],
    POST: [
      'bank-accounts',
      'bank-accounts/' + id + '/disable',
      'bank-accounts/env/disable',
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
    DELETE: ['bank-accounts/sepay-api'],
    PUT: ['bank-accounts/sepay-api', 'bank-accounts/env', 'bank-accounts/' + id, 'security', 'account'],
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
    'platform/bank-accounts/x/disable',
    'platform/bank-accounts/' + id + '/delete',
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
it('A2 và M1 chỉ mở 14 cặp phương thức và đường dẫn', () => {
  for (const [method, paths] of Object.entries({
    GET: ['overview', 'users/'+id, 'shops/'+id],
    POST: ['users/search','shops/search',...['resend-verification','send-password-reset','revoke-sessions','lock','unlock','reset-2fa','delete'].map(k=>'users/'+id+'/'+k),
      'shops/'+id+'/suspend','shops/'+id+'/resume'],
  })) for (const path of paths) for (const verb of ['GET','POST','PUT','DELETE']) {
    expect(allowedPath(verb,['platform',...path.split('/')])).toBe(method===verb);
  }
  for (const path of ['users/search/lock','shops/'+id+'/delete','users/'+id+'/delete/extra','users/'+id+'/suspend','shops/'+id+'/lock','users/'+id+'/reset-2fa/extra','shops/'+id+'/ledger','users/'+'-'.repeat(36)+'/lock'])
    expect(allowedPath('POST',['platform',...path.split('/')])).toBe(false);
});

it('A2b: chỉ mở ghi chú, lịch sử, sửa tên và email của người dùng', () => {
  const user = ['platform', 'users', randomUUID()];
  const allowed = (method: string, path: string) => allowedPath(method, [...user, path]);
  for (const path of ['notes', 'history']) expect(allowed('GET', path)).toBe(true);
  for (const path of ['notes', 'rename', 'request-email', 'resend-email', 'cancel-email']) expect(allowed('POST', path)).toBe(true);
  for (const path of ['history', 'email']) expect(allowed('POST', path)).toBe(false);
  expect(allowed('GET', 'rename')).toBe(false);
  expect(allowedPath('GET', ['platform', 'shops', randomUUID(), 'notes'])).toBe(false);
  expect(allowedPath('DELETE', [...user, 'notes'])).toBe(false);
});

it.each(['users', 'shops'])('chỉ chuyển đúng đường dẫn tính năng của %s', (target) => {
  const path = ['platform', target, id, 'features'];
  expect(allowedPath('GET', path)).toBe(true);
  expect(allowedPath('PUT', [...path, 'members'])).toBe(true);
  expect(allowedPath('PUT', [...path, 'wallet_gateways'])).toBe(true);
  expect(allowedPath('POST', path)).toBe(false);
  expect(allowedPath('PUT', [...path, '../other'])).toBe(false);
});

it('Mini App chỉ mở hai đường đọc và một đường ghi hỗ trợ theo UUID', () => {
  for (const [suffix, verb] of [['', 'GET'], ['/' + id, 'GET'], ['/' + id + '/support', 'PUT'], ['/x', ''], ['/x/support', ''], ['/' + id + '/notes', '']]) {
    for (const method of ['GET', 'PUT', 'POST', 'DELETE'])
      expect(allowedPath(method, ('platform/miniapps' + suffix).split('/'))).toBe(verb === method);
  }
});

it('chỉ mở đúng GET và 4 đường PUT cho sales-settings', () => {
  for (const [suffix, verb] of [
    ['', 'GET'], ['/support', 'PUT'], ['/features', 'PUT'], ['/addons', 'PUT'], ['/free-plan', 'PUT'],
    ['/other', ''], ['/support/extra', ''],
  ]) {
    for (const method of ['GET', 'PUT', 'POST', 'PATCH', 'DELETE'])
      expect(allowedPath(method, ('platform/sales-settings' + suffix).split('/'))).toBe(verb === method);
  }
});
