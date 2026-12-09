/**
 * Nội dung CMS của shop demo (tự viết). Bỏ qua loại đã có dữ liệu.
 * Dịch vụ, banner, ưu đãi, tin dùng lại ảnh chụp của mẫu spa (nguồn ghi ở credits.json);
 * danh mục và sản phẩm mỹ phẩm dùng ảnh trong scripts/demo-photos (nguồn ghi ở credits.json).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const SPA_PHOTOS = join(__dirname, '../src/templates/images/spa');
const COSMETIC_PHOTOS = join(__dirname, 'demo-photos');

type Call = (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any }>;

const toServices = { kind: 'page', page: 'services' } as const;
const toPromos = { kind: 'page', page: 'promotions' } as const;

/** `photo`: số ảnh trong thư mục ảnh mẫu spa; `cosmetic`: số ảnh trong demo-photos. */
type Item = { title: string; data: Record<string, unknown>; photo?: number; cosmetic?: number };

const CONTENT: Record<'banner' | 'service' | 'promotion' | 'post', Item[]> = {
  banner: [
    { title: 'Thư giãn trọn vẹn cuối tuần', data: { subtitle: 'Đặt lịch online, giữ chỗ trong 30 giây', link: toServices }, photo: 0 },
    { title: 'Liệu trình da mới cho mùa hè', data: { subtitle: 'Tư vấn miễn phí với chuyên viên', link: toServices }, cosmetic: 0 },
    { title: 'Thành viên mới nhận quà', data: { subtitle: 'Tích điểm cho mỗi lần sử dụng dịch vụ', link: toPromos }, photo: 5 },
  ],
  service: [
    { title: 'Massage cổ vai gáy', data: { price: 320000, originalPrice: 400000, sessions: 5, durationMin: 60 }, photo: 1 },
    { title: 'Massage toàn thân đá nóng', data: { price: 450000, durationMin: 90 }, photo: 4 },
    { title: 'Chăm sóc da chuyên sâu', data: { price: 380000, originalPrice: 460000, sessions: 4, durationMin: 75 }, photo: 2 },
    { title: 'Gội đầu thảo dược', data: { price: 150000, durationMin: 45 }, photo: 3 },
  ],
  promotion: [
    { title: 'Gói thư giãn đôi', data: { label: 'Ưu đãi lên tới', highlight: '25%', note: 'Áp dụng cho 2 khách', ctaLabel: 'Đặt ngay', link: toServices }, photo: 5 },
    { title: 'Quà sinh nhật', data: { label: 'Dành cho thành viên', highlight: 'Tặng voucher', note: 'Trong tháng sinh nhật', ctaLabel: 'Chi tiết', link: toPromos }, photo: 0 },
    { title: 'Liệu trình chăm sóc da', data: { label: 'Giá ưu đãi', highlight: 'Từ 390K', note: 'Số suất có hạn', ctaLabel: 'Xem ngay', link: toServices }, photo: 2 },
  ],
  post: [
    { title: '5 bước chăm sóc da buổi tối đơn giản tại nhà', data: { tag: 'Cẩm nang', publishedAt: '2026-11-28' }, photo: 2 },
    { title: 'Khai trương chi nhánh mới, ưu đãi trong tuần đầu', data: { tag: 'Sự kiện', publishedAt: '2026-11-20' }, photo: 0 },
    { title: 'Lịch làm việc dịp cuối năm và cách đặt lịch trước', data: { tag: 'Thông báo', publishedAt: '2026-11-12' }, photo: 5 },
  ],
};

export async function seedContent(api: string, headers: Record<string, string>, call: Call): Promise<void> {
  for (const [kind, items] of Object.entries(CONTENT)) {
    const existing = await call('GET', `/v1/manage/content/${kind}`, undefined, headers);
    if (existing.status !== 200) throw new Error(`Đọc ${kind} lỗi ${existing.status}`);
    if (existing.json.length > 0) continue;

    for (const [i, item] of items.entries()) {
      let imageId: string | null = null;
      const file = item.cosmetic !== undefined ? join(COSMETIC_PHOTOS, `${item.cosmetic}.jpg`) : item.photo !== undefined ? join(SPA_PHOTOS, `${item.photo}.jpg`) : null;
      if (file) {
        const res = await fetch(`${api}/v1/manage/media`, {
          method: 'POST',
          headers: { ...headers, 'content-type': 'image/jpeg' },
          body: new Uint8Array(readFileSync(file)),
        });
        if (res.status !== 201) throw new Error(`Tải ảnh lỗi ${res.status}: ${await res.text()}`);
        imageId = ((await res.json()) as { id: string }).id;
      }
      const r = await call('POST', `/v1/manage/content/${kind}`, { title: item.title, data: item.data, imageId, sortOrder: i }, headers);
      if (r.status !== 201) throw new Error(`Tạo ${kind} lỗi ${r.status}: ${JSON.stringify(r.json)}`);
    }
  }
}

type SeedProduct = [name: string, category: string, price: number, original: number | null, unit: string, featured: boolean, photo: number];

const CATEGORIES: { title: string; children: string[]; photo: number }[] = [
  { title: 'Chăm sóc da', children: ['Làm sạch', 'Dưỡng ẩm'], photo: 0 },
  { title: 'Tóc và cơ thể', children: ['Dầu gội', 'Tinh dầu'], photo: 1 },
];

const PRODUCTS: SeedProduct[] = [
  ['Sữa rửa mặt dịu nhẹ', 'Làm sạch', 189000, 229000, 'Tuýp 120ml', true, 2],
  ['Nước tẩy trang cho da nhạy cảm', 'Làm sạch', 165000, null, 'Chai 300ml', false, 3],
  ['Kem dưỡng ẩm phục hồi', 'Dưỡng ẩm', 320000, 400000, 'Hũ 50g', true, 4],
  ['Serum cấp nước', 'Dưỡng ẩm', 285000, null, 'Chai 30ml', false, 5],
  ['Dầu gội thảo dược', 'Dầu gội', 145000, 175000, 'Chai 500ml', false, 6],
  ['Tinh dầu massage oải hương', 'Tinh dầu', 120000, null, 'Chai 100ml', true, 7],
];

/** Danh mục và sản phẩm demo. Bỏ qua nếu shop đã có sản phẩm hoặc danh mục. */
export async function seedCatalog(api: string, headers: Record<string, string>, call: Call): Promise<void> {
  for (const kind of ['category', 'product']) {
    const r = await call('GET', `/v1/manage/content/${kind}`, undefined, headers);
    if (r.status !== 200) throw new Error(`Đọc ${kind} lỗi ${r.status}`);
    if (r.json.length > 0) return;
  }
  const image = async (photo: number) => {
    const res = await fetch(`${api}/v1/manage/media`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'image/jpeg' },
      body: new Uint8Array(readFileSync(join(COSMETIC_PHOTOS, `${photo}.jpg`))),
    });
    if (res.status !== 201) throw new Error(`Tải ảnh lỗi ${res.status}: ${await res.text()}`);
    return ((await res.json()) as { id: string }).id;
  };
  const create = async (kind: string, body: object) => {
    const r = await call('POST', `/v1/manage/content/${kind}`, body, headers);
    if (r.status !== 201) throw new Error(`Tạo ${kind} lỗi ${r.status}: ${JSON.stringify(r.json)}`);
    return r.json.id as string;
  };

  const ids = new Map<string, string>();
  for (const [i, root] of CATEGORIES.entries()) {
    const rootId = await create('category', { title: root.title, data: {}, imageId: await image(root.photo), sortOrder: i });
    for (const [j, child] of root.children.entries()) {
      ids.set(child, await create('category', { title: child, data: {}, parentId: rootId, imageId: await image(root.photo), sortOrder: j }));
    }
  }
  for (const [i, [title, category, price, original, unit, featured, photo]] of PRODUCTS.entries()) {
    await create('product', {
      title,
      parentId: ids.get(category),
      imageId: await image(photo),
      sortOrder: i,
      data: {
        price,
        ...(original ? { originalPrice: original } : {}),
        unit,
        featured,
        description: 'Nội dung mô tả mẫu để xem bố cục trang chi tiết. Chủ shop thay bằng mô tả thật: thành phần, công dụng, cách dùng.',
        gallery: i === 0 ? [await image(3), await image(5)] : [],
      },
    });
  }
}
