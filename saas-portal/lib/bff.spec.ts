import { allowedPath, clientIp, cookieAges, createRefresher, forward, sameOrigin, type Tokens, withoutTokens } from './bff';

const T: Tokens = { accessToken: 'new-access', refreshToken: 'new-refresh', expiresIn: 900 };
const res = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (b: ArrayBuffer | null) => (b ? JSON.parse(new TextDecoder().decode(b)) : null);

describe('createRefresher', () => {
  it('nhiều request song song và đến trễ chỉ làm mới một lần', async () => {
    const f = jest.fn(async () => res(200, T));
    const refresh = createRefresher('http://api', f as unknown as typeof fetch);
    const [a, b] = await Promise.all([refresh('old'), refresh('old')]);
    const c = await refresh('old');
    expect(f).toHaveBeenCalledTimes(1);
    expect([a, b, c]).toEqual([T, T, T]);
  });

  it('phiên hỏng trả null; API lỗi tạm thời thì ném lỗi và cho thử lại', async () => {
    expect(await createRefresher('http://api', (async () => res(401)) as unknown as typeof fetch)('x')).toBeNull();
    const f = jest.fn().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(200, T));
    const refresh = createRefresher('http://api', f as unknown as typeof fetch);
    await expect(refresh('x')).rejects.toThrow();
    expect(await refresh('x')).toEqual(T);
  });
});

describe('clientIp', () => {
  it('lấy mục cuối của X-Forwarded-For (IP do proxy ghi), bỏ giá trị lạ', () => {
    expect(clientIp('203.0.113.5')).toBe('203.0.113.5');
    expect(clientIp('1.2.3.4, 203.0.113.5')).toBe('203.0.113.5');
    expect(clientIp(' ::1 ')).toBe('::1');
    expect(clientIp('2001:db8::1')).toBe('2001:db8::1');
    expect(clientIp(null)).toBeNull();
    expect(clientIp('')).toBeNull();
    expect(clientIp('1.2.3.4, <script>')).toBeNull();
  });
});

describe('allowedPath / sameOrigin', () => {
  it('chỉ cho Manage API, quản trị nền tảng và auth/me', () => {
    expect(allowedPath(['manage', 'content', 'service'])).toBe(true);
    expect(allowedPath(['platform', 'topups'])).toBe(false);
    expect(allowedPath(['auth', 'me'])).toBe(true);
    expect(allowedPath(['auth', 'locale'])).toBe(true);
    expect(allowedPath(['auth', 'email', 'resend'])).toBe(true);
    for (const ok of [['auth', '2fa', 'setup'], ['auth', '2fa', 'enable'], ['auth', '2fa', 'disable'], ['auth', '2fa', 'recovery-codes'], ['auth', 'invites', 'accept']]) {
      expect(allowedPath(ok)).toBe(true);
    }
    // Xem lời mời không cần phiên: đi /api/auth/invite-preview, không qua proxy.
    expect(allowedPath(['auth', 'invites', 'preview'])).toBe(false);
    expect(allowedPath(['auth', '2fa'])).toBe(false);
    expect(allowedPath(['public', 'sales-info'], 'GET')).toBe(true);
    expect(allowedPath(['public', 'sales-info'], 'POST')).toBe(false);
    for (const bad of [['auth', 'email', 'verify'], ['auth', 'password', 'reset'], ['auth', 'email']]) expect(allowedPath(bad)).toBe(false);
    for (const bad of [[], ['manage'], ['auth', 'refresh'], ['auth', 'login'], ['public', 'content'], ['manage', '..', 'auth'], ['manage', 'a/b'], ['manage', '%2e%2e'], ['platform']]) {
      expect(allowedPath(bad)).toBe(false);
    }
  });

  it('request ghi phải cùng origin', () => {
    expect(sameOrigin('GET', null, 'portal')).toBe(true);
    expect(sameOrigin('POST', 'http://localhost:3200', 'localhost:3200')).toBe(true);
    expect(sameOrigin('POST', 'http://localhost:5173', 'localhost:3200')).toBe(false);
    expect(sameOrigin('DELETE', null, 'localhost:3200')).toBe(false);
    expect(sameOrigin('PUT', 'null', 'localhost:3200')).toBe(false);
  });
});

describe('forward', () => {
  const deps = (fetchFn: jest.Mock, refresh: jest.Mock) => ({ apiUrl: 'http://api', fetchFn: fetchFn as unknown as typeof fetch, refresh });

  it('gắn token và shop; không làm mới khi còn hạn', async () => {
    const f = jest.fn(async () => res(200, [1]));
    const refresh = jest.fn();
    const r = await forward(deps(f, refresh), { method: 'GET', path: 'manage/content/post', accessToken: 'a', refreshToken: 'r', merchantId: 'm' });
    expect(f).toHaveBeenCalledWith('http://api/v1/manage/content/post', expect.objectContaining({ headers: { authorization: 'Bearer a', 'x-merchant-id': 'm' } }));
    expect(refresh).not.toHaveBeenCalled();
    expect(r.tokens).toBeUndefined();
    expect(text(r.body)).toEqual([1]);
  });

  it('gửi ngôn ngữ đang chọn để API trả câu lỗi và gửi thư đúng tiếng, kể cả tiếng Việt', async () => {
    const sent = async (locale?: 'vi' | 'en' | 'zh-CN') => {
      const f = jest.fn(async () => res(200));
      await forward(deps(f, jest.fn()), { method: 'GET', path: 'auth/me', accessToken: 'a', locale });
      return ((f.mock.calls as unknown as [string, RequestInit][])[0]![1].headers as Record<string, string>)['x-locale'];
    };
    expect([await sent(), await sent('vi'), await sent('en'), await sent('zh-CN')]).toEqual([undefined, 'vi', 'en', 'zh-CN']);
  });

  it('chuyển IP trình duyệt sang API qua X-Forwarded-For', async () => {
    const f = jest.fn(async () => res(200, {}));
    await forward(deps(f, jest.fn()), { method: 'POST', path: 'auth/email/resend', accessToken: 'a', clientIp: '203.0.113.5' });
    expect(f).toHaveBeenCalledWith('http://api/v1/auth/email/resend', expect.objectContaining({ headers: { authorization: 'Bearer a', 'x-forwarded-for': '203.0.113.5' } }));
  });

  it('401 thì làm mới, gọi lại một lần và trả token mới để ghi cookie', async () => {
    const f = jest.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(200, { ok: 1 }));
    const r = await forward(deps(f, jest.fn(async () => T)), { method: 'GET', path: 'auth/me', accessToken: 'old', refreshToken: 'r' });
    expect(r.status).toBe(200);
    expect(r.tokens).toEqual(T);
    expect(f.mock.calls[1][1].headers.authorization).toBe('Bearer new-access');
  });

  it('không làm mới được → 401 và xóa cookie', async () => {
    const r = await forward(deps(jest.fn(async () => res(401)), jest.fn(async () => null)), { method: 'GET', path: 'auth/me', accessToken: 'x', refreshToken: 'r' });
    expect(r).toMatchObject({ status: 401, clear: true });
  });

  it('API sập → 502, không xóa phiên', async () => {
    const r = await forward(deps(jest.fn().mockRejectedValue(new TypeError('down')), jest.fn()), { method: 'GET', path: 'auth/me', accessToken: 'x' });
    expect(r.status).toBe(502);
    expect(r.clear).toBeUndefined();
  });

  it('làm mới xong mà lệnh sau lỗi mạng: vẫn trả token mới để ghi cookie (S530)', async () => {
    const f = jest.fn().mockResolvedValueOnce(res(401)).mockRejectedValueOnce(new TypeError('down'));
    const r = await forward(deps(f, jest.fn(async () => T)), { method: 'GET', path: 'auth/me', accessToken: 'old', refreshToken: 'r' });
    expect(r).toMatchObject({ status: 502, tokens: T });
  });
});

describe('Ghi nhớ tài khoản (S279)', () => {
  it('có ghi nhớ: cookie sống theo hạn API trả; không ghi nhớ: cookie mất khi đóng trình duyệt', () => {
    expect(cookieAges({ ...T, remember: true, refreshExpiresIn: 604800 })).toEqual({ access: 900, refresh: 604800 });
    expect(cookieAges({ ...T, remember: false, refreshExpiresIn: 43200 })).toEqual({});
  });

  it('trình duyệt không nhận token nào', () => {
    expect(withoutTokens({ ...T, refreshExpiresIn: 1, sessionId: 's', remember: true, user: { id: 'u' } })).toEqual({ user: { id: 'u' } });
  });
});
