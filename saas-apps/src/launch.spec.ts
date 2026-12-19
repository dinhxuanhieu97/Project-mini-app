import { defaultAppConfig } from '@saas/schema';
import { loadLaunch, merchantIdFrom, previewFrom } from './launch';

const MID = '0190a5f2-1111-7000-8000-000000000001';

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () =>
    ({ status, ok: status >= 200 && status < 300, json: async () => body }) as Response) as unknown as typeof fetch;
}

const okBody = (config: unknown) => ({
  merchant: { id: MID, name: 'Luna Spa' },
  app: { id: MID, releaseVersion: 1 },
  runtimeVersion: 1,
  config,
});

describe('merchantIdFrom', () => {
  it('chỉ nhận UUID hợp lệ', () => {
    expect(merchantIdFrom(`?merchantId=${MID.toUpperCase()}`)).toBe(MID);
    expect(merchantIdFrom('?merchantId=abc')).toBeNull();
    expect(merchantIdFrom('')).toBeNull();
    expect(merchantIdFrom(`?merchantId=${MID}%27%20OR%201=1`)).toBeNull();
  });
});

describe('loadLaunch', () => {
  it('thiếu merchantId thì không gọi API', async () => {
    const f = jest.fn();
    expect(await loadLaunch('http://api', null, f as unknown as typeof fetch)).toEqual({ ok: false, reason: 'missing_merchant' });
    expect(f).not.toHaveBeenCalled();
  });

  it('gọi đúng endpoint public và trả config đã kiểm (điền mặc định)', async () => {
    const f = jest.fn(fakeFetch(200, okBody(defaultAppConfig('Luna Spa'))));
    const r = await loadLaunch('http://api/', MID, f);
    expect(f).toHaveBeenCalledWith(`http://api/v1/public/miniapp-launch?merchantId=${MID}`, expect.anything());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.launch.merchant.name).toBe('Luna Spa');
      expect(r.launch.config.theme.radius).toBe(12); // mặc định được điền
    }
  });

  it('404 nghĩa là shop chưa xuất bản', async () => {
    expect(await loadLaunch('http://api', MID, fakeFetch(404, {}))).toEqual({ ok: false, reason: 'not_published' });
  });

  it('lỗi mạng và lỗi server được báo riêng', async () => {
    const boom = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await loadLaunch('http://api', MID, boom)).toMatchObject({ ok: false, reason: 'network' });
    expect(await loadLaunch('http://api', MID, fakeFetch(500, {}))).toMatchObject({ ok: false, reason: 'server' });
  });

  it('từ chối config có khối runtime này chưa được thẩm định', async () => {
    const cfg = defaultAppConfig('x');
    cfg.pages.home.blocks.push({ id: 'g', type: 'mini_game', variant: 'spin', props: {} });
    const r = await loadLaunch('http://api', MID, fakeFetch(200, okBody(cfg)));
    expect(r).toMatchObject({ ok: false, reason: 'incompatible' });
  });

  it('từ chối config bật tính năng runtime v1 chưa có', async () => {
    const cfg = { ...defaultAppConfig('x'), features: { miniChat: false, miniGame: true } };
    expect(await loadLaunch('http://api', MID, fakeFetch(200, okBody(cfg)))).toMatchObject({ ok: false, reason: 'incompatible' });
  });
});

describe('xem thử bản nháp', () => {
  const TOKEN = 'eyJtIjoiYSJ9.abc_DEF-123';
  it('phân biệt vắng mã xem thử với mã rỗng hoặc sai dạng', () => {
    expect(previewFrom('')).toBeNull();
    expect(previewFrom(`?merchantId=${MID}&preview=${TOKEN}`)).toBe(TOKEN);
    for (const bad of ['?preview=', '?preview=abc', '?preview=a.b.c', '?preview=a%20b.c', `?preview=${'a'.repeat(300)}.b`]) {
      expect(previewFrom(bad)).toBe('');
    }
  });
  it('mã sai dạng hiện màn hết hạn mà không tải bản công khai', async () => {
    const f = jest.fn(fakeFetch(200, okBody(defaultAppConfig('Luna Spa'))));
    expect(await loadLaunch('http://api', MID, f, previewFrom('?preview=abc'))).toEqual({ ok: false, reason: 'preview_expired' });
    expect(f).not.toHaveBeenCalled();
  });
  it('gửi preview lên API, đánh dấu launch.preview', async () => {
    const f = jest.fn(fakeFetch(200, { ...okBody(defaultAppConfig('Luna Spa')), preview: true }));
    const r = await loadLaunch('http://api', MID, f, TOKEN);
    expect(f).toHaveBeenCalledWith(`http://api/v1/public/miniapp-launch?merchantId=${MID}&preview=${TOKEN}`, expect.anything());
    expect(r.ok && r.launch.preview).toBe(true);
  });
  it('401 khi có mã thì báo mã hết hạn; không có mã thì là lỗi máy chủ', async () => {
    expect(await loadLaunch('http://api', MID, fakeFetch(401, {}), TOKEN)).toEqual({ ok: false, reason: 'preview_expired' });
    expect((await loadLaunch('http://api', MID, fakeFetch(401, {}))).ok).toBe(false);
  });
  it('đọc hết thân phản hồi 401 trước khi báo mã hết hạn', async () => {
    const response = new Response('{"code":"PREVIEW_EXPIRED"}', { status: 401 });
    expect(await loadLaunch('http://api', MID, async () => response, TOKEN))
      .toEqual({ ok: false, reason: 'preview_expired' });
    expect(response.bodyUsed).toBe(true);
  });
  it('không có mã thì launch không bị đánh dấu preview dù API nói gì', async () => {
    const r = await loadLaunch('http://api', MID, fakeFetch(200, { ...okBody(defaultAppConfig('X')), preview: true }));
    expect(r.ok && r.launch.preview).toBeUndefined();
  });
});
