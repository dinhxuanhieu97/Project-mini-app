import { defaultAppConfig } from '@saas/schema';
import { demoPost, demoProduct, loadTemplate, templateFrom } from './template-demo';

const P = '00000000-0000-4000-8000-000000000003';
const N = '00000000-0000-4000-8000-000000000005';
const IMG = 'https://api.test/v1/public/templates/spa/images/3';

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () => ({ status, ok: status >= 200 && status < 300, json: async () => body }) as Response) as unknown as typeof fetch;
}

const content = {
  banners: [],
  services: [],
  promotions: [],
  news: [{ id: N, title: 'Mở cửa ngày lễ', tag: 'Tin', publishedAt: '2026-01-02' }],
  categories: [],
  products: [{ id: P, imageUrl: IMG, name: 'Trà gừng', price: 45000, originalPrice: 50000, unit: 'Ly', featured: false, createdAt: '2026-01-01T00:00:00.000Z' }],
};
const body = { slug: 'spa', name: 'Mộc Hương Spa', config: defaultAppConfig('Mộc Hương Spa'), content, details: { products: { [P]: 'Pha từ gừng tươi.' }, posts: { [N]: 'Cửa hàng mở cửa cả ngày lễ.' } } };

describe('templateFrom', () => {
  it('nhận mã mẫu hợp lệ, báo sai khi mã lạ hoặc lặp', () => {
    expect(templateFrom('?mau=spa')).toBe('spa');
    expect(templateFrom('')).toBeNull();
    expect(templateFrom('?merchantId=x')).toBeNull();
    expect(templateFrom('?mau=SPA%27')).toBe('');
    expect(templateFrom('?mau=spa&mau=fnb')).toBe('');
  });
});

describe('loadTemplate', () => {
  it('đọc mẫu từ Public API, dựng cửa hàng xem thử có cờ demo', async () => {
    const f = jest.fn(fakeFetch(200, body));
    const { result, demo } = await loadTemplate('http://api/', 'spa', f);
    expect(f).toHaveBeenCalledWith('http://api/v1/public/templates/spa', expect.anything());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.launch.demo).toBe(true);
    expect(result.launch.preview).toBeUndefined();
    expect(result.launch.merchant).toEqual({ id: 'mau-spa', name: 'Mộc Hương Spa' });
    expect(demo?.data.news?.[0]?.date).toBe('02/01/2026');
    expect(demo?.data.products?.[0]?.name).toBe('Trà gừng');
  });

  it('mã sai thì không gọi API', async () => {
    const f = jest.fn();
    expect((await loadTemplate('http://api', '', f as unknown as typeof fetch)).result).toEqual({ ok: false, reason: 'template_missing' });
    expect(f).not.toHaveBeenCalled();
  });

  it('mẫu không còn, lỗi mạng, lỗi máy chủ, dữ liệu hỏng', async () => {
    expect((await loadTemplate('http://api', 'cu', fakeFetch(404, {}))).result).toEqual({ ok: false, reason: 'template_missing' });
    expect((await loadTemplate('http://api', 'spa', fakeFetch(500, {}))).result).toMatchObject({ ok: false, reason: 'server' });
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect((await loadTemplate('http://api', 'spa', down)).result).toMatchObject({ ok: false, reason: 'network' });
    expect((await loadTemplate('http://api', 'spa', fakeFetch(200, { ...body, content: { products: 'x' } }))).result).toMatchObject({ ok: false, reason: 'server' });
    expect((await loadTemplate('http://api', 'spa', fakeFetch(200, { ...body, config: { version: 99 } }))).result).toMatchObject({ ok: false, reason: 'incompatible' });
  });

  it('thiếu phần chi tiết vẫn mở được, trang chi tiết không có mô tả', async () => {
    const { result, demo } = await loadTemplate('http://api', 'spa', fakeFetch(200, { ...body, details: undefined }));
    expect(result.ok).toBe(true);
    const r = demoProduct(demo!, P);
    expect(r.ok && r.product.description).toBeFalsy();
  });
});

describe('trang chi tiết khi xem mẫu', () => {
  it('sản phẩm có mô tả và ảnh; id lạ thì báo không còn', async () => {
    const { demo } = await loadTemplate('http://api', 'spa', fakeFetch(200, body));
    expect(demoProduct(demo!, P)).toEqual({
      ok: true,
      product: expect.objectContaining({ id: P, name: 'Trà gừng', price: 45000, originalPrice: 50000, unit: 'Ly', description: 'Pha từ gừng tươi.', images: [IMG], variants: [] }),
    });
    expect(demoProduct(demo!, N)).toEqual({ ok: false, reason: 'gone' });
  });

  it('bài viết có nội dung; id lạ thì báo không còn', async () => {
    const { demo } = await loadTemplate('http://api', 'spa', fakeFetch(200, body));
    expect(demoPost(demo!, N)).toEqual({ ok: true, post: { id: N, title: 'Mở cửa ngày lễ', tag: 'Tin', date: '02/01/2026', body: 'Cửa hàng mở cửa cả ngày lễ.' } });
    expect(demoPost(demo!, P)).toEqual({ ok: false, reason: 'gone' });
  });
});
