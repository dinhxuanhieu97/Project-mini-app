import type { BlockData } from '@saas/blocks';

const names = ['Mục mẫu 1', 'Mục mẫu 2', 'Mục mẫu 3', 'Mục mẫu 4'];
const list = <T>(make: (name: string, i: number) => T) => names.map(make);

const SAMPLES: Required<Pick<BlockData, 'categories' | 'products' | 'services' | 'promotions' | 'news'>> = {
  categories: list((name, i) => ({ id: `c${i}`, name })),
  products: list((name, i) => ({ id: `p${i}`, name: `Sản phẩm ${name.slice(-1)}`, price: 90000 + i * 30000, originalPrice: i % 2 ? undefined : 150000 })),
  services: list((name, i) => ({ id: `s${i}`, name: `Dịch vụ ${name.slice(-1)}`, price: 150000 + i * 50000, durationMin: 60 })),
  promotions: list((name, i) => ({ id: `u${i}`, title: `Ưu đãi ${name.slice(-1)}`, highlight: `${10 + i * 5}%`, ctaLabel: 'Xem ngay', link: { kind: 'page', page: 'promotions' } as const })),
  news: list((name, i) => ({ id: `n${i}`, title: `Bài viết ${name.slice(-1)}`, date: '14/12/2026' })),
};

/** Để hình trong thư viện khối không trống: mục nào shop chưa có thì lấy dữ liệu mẫu. */
export function withSamples(data: BlockData | undefined): BlockData {
  const out: BlockData = { ...data };
  for (const key of Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]) {
    if (!out[key]?.length) Object.assign(out, { [key]: SAMPLES[key] });
  }
  return out;
}
