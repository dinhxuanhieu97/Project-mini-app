import { withSamples } from './sample-data';

describe('dữ liệu cho hình trong thư viện khối', () => {
  it('shop chưa có gì thì dùng dữ liệu mẫu', () => {
    const d = withSamples(undefined);
    for (const k of ['categories', 'products', 'services', 'promotions', 'news'] as const) expect(d[k]!.length).toBeGreaterThan(1);
  });
  it('mục shop đã có thì giữ, mục trống mới lấy mẫu', () => {
    const products = [{ id: 'p', name: 'Hàng thật', price: 1000 }];
    const d = withSamples({ products, services: [] });
    expect(d.products).toBe(products);
    expect(d.services!.length).toBeGreaterThan(0);
  });
});
