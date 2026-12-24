import { loadPost } from './post';
import { loadProduct } from './product';
import { loadContent } from './content';

const ID = '0190a5f2-0000-7000-8000-000000000001';
const empty = { banners: [], services: [], promotions: [], news: [] };
const fake = (status: number, body: unknown) =>
  (async () => ({ ok: status === 200, status, json: async () => body }) as Response) as unknown as typeof fetch;

describe('loadContent', () => {
  it('chuyển ngày sang dd/mm/yyyy', async () => {
    const data = await loadContent('http://api', ID, fake(200, { ...empty, news: [{ id: ID, title: 'Tin', publishedAt: '2026-11-28' }] }));
    expect(data?.news?.[0]?.date).toBe('28/11/2026');
  });

  it('ghép số còn của biến thể; máy chủ bản cũ không gửi số thì vẫn đọc được', async () => {
    const v = { id: '0190a5f2-0000-4000-8000-000000000002', name: 'M', price: 1 };
    const p = { id: ID, name: 'Áo', price: 1, featured: false, createdAt: '2026-12-23T00:00:00.000Z', variants: [v] };
    const read = async (extra: object) => (await loadContent('http://api', ID, fake(200, { ...empty, products: [{ ...p, ...extra }] })))?.products?.[0];
    expect(await read({ variantStock: { [v.id]: 0 } })).toEqual({ ...p, variants: [{ ...v, stock: 0 }] });
    expect(await read({})).toEqual(p);
  });

  it('loại dữ liệu có liên kết ra ngoài hoặc ảnh giao thức lạ', async () => {
    const link = { ...empty, banners: [{ id: ID, title: 'x', link: { kind: 'url', url: 'https://evil.example' } }] };
    const img = { ...empty, banners: [{ id: ID, title: 'x', imageUrl: 'javascript:alert(1)' }] };
    expect(await loadContent('http://api', ID, fake(200, link))).toBeUndefined();
    expect(await loadContent('http://api', ID, fake(200, img))).toBeUndefined();
  });

  it('lỗi API hoặc mạng không ném ra ngoài', async () => {
    expect(await loadContent('http://api', ID, fake(500, {}))).toBeUndefined();
    const boom = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await loadContent('http://api', ID, boom)).toBeUndefined();
  });
});

describe('chờ quá lâu (S445)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('quá 20 giây thì dừng và coi là lỗi để khách bấm Thử lại', async () => {
    const hang = ((_: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    const got = loadContent('http://api', ID, hang);
    const settled = jest.fn();
    void got.then(settled);
    await jest.advanceTimersByTimeAsync(19_000);
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1_000);
    expect(await got).toBeUndefined();
  });

  it('tải xong thì không để lại hẹn giờ', async () => {
    await loadContent('http://api', ID, fake(200, empty));
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('đọc nội dung khi xem thử', () => {
  it.each([
    ['content', (fetchFn: typeof fetch) => loadContent('http://api/', ID, fetchFn, 'abc.def'), 'preview_expired'],
    [`posts/${ID}`, (fetchFn: typeof fetch) => loadPost('http://api/', ID, ID, fetchFn, 'abc.def'), { ok: false, reason: 'preview_expired' }],
    [`products/${ID}`, (fetchFn: typeof fetch) => loadProduct('http://api/', ID, ID, fetchFn, 'abc.def'), { ok: false, reason: 'preview_expired' }],
  ] as const)('gửi mã cho %s và báo mã hết hạn khi API từ chối', async (path, load, error) => {
    const fetchFn = jest.fn(fake(401, { code: 'PREVIEW_EXPIRED' }));
    expect(await load(fetchFn)).toEqual(error);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(`http://api/v1/public/${path}?merchantId=${ID}&preview=abc.def`, expect.anything());
  });
});
