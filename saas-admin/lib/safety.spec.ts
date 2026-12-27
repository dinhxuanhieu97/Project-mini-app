import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { handle } from './server';

it.each(['features/auth/Login.tsx', 'components/ui/ConfirmDialog.tsx'])(
  'form %s không dùng GET khi JavaScript chưa sẵn sàng',
  (file) => {
    const form = readFileSync(join(__dirname, '..', file), 'utf8').match(/<form\b[^>]+/g);
    expect(form?.length).toBe(1);
    expect(form?.[0]).toMatch(/method="post"/i);
  },
);
afterEach(() => jest.restoreAllMocks());
function login(origin: string) {
  const req = new NextRequest('https://admin.test/api/auth/login', {
    method: 'POST',
    headers: { origin, host: 'admin.test', 'x-forwarded-for': '10.1.1.1, 192.0.2.1' },
    body: '{}',
  });
  return handle(req, 'platform/auth/login');
}
it('từ chối khác nguồn trước khi gọi API', async () => {
  const api = jest.spyOn(global, 'fetch').mockRejectedValue(new Error());
  expect((await login('https://other.test')).status).toBe(403);
  expect(api).not.toHaveBeenCalled();
});
it('đăng nhập chỉ trả cookie phiên HttpOnly riêng, chuyển đúng IP cuối', async () => {
  const api = jest
    .spyOn(global, 'fetch')
    .mockResolvedValue(Response.json({ accessToken: randomUUID(), refreshToken: randomUUID() }));
  const r = await login('https://admin.test');
  expect(await r.json()).toEqual({ ok: true });
  expect(r.cookies.getAll().map((c) => c.name)).toEqual(['saas_admin_at', 'saas_admin_rt']);
  for (const c of r.cookies.getAll()) {
    expect(c.path).toBe('/api');
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe('strict');
    expect(c.maxAge).toBeUndefined();
  }
  expect(api.mock.calls[0]?.[0]).toMatch(/\/v1\/platform\/auth\/login$/);
  expect(new Headers(api.mock.calls[0]?.[1]?.headers).get('x-forwarded-for')).toBe('192.0.2.1');
});
