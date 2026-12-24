import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppConfig, chatInNavCenter, validateAppConfig, type Link } from '@saas/schema';
import { expectedBanLeA } from './ban-le-a.expected';
import { expectedBanLeB } from './ban-le-b.expected';
import { expectedBanLeC } from './ban-le-c.expected';
import { expectedCauVong } from './giao-duc-cau-vong.expected';
import { TEMPLATES, findTemplate, templateConfig, templateContent, type PostIds } from './catalog';

const page = (p: Extract<Link, { kind: 'page' }>['page']): Link => ({ kind: 'page', page: p });
const CHAT: Link = { kind: 'chat_oa' };

/** Nhãn nói gì thì nút mở đúng thứ đó (S159). Thêm hay đổi nút thì khai đích ở đây. */
const EXPECTED: Record<string, [label: string, link: Link][]> = {
  'da-khoa-la-non': [
    ['Đặt lịch khám', page('services')], ['Tin sức khỏe', page('news')], ['Nhắn tư vấn', CHAT],
  ],
  'phong-kham-nang-am': [
    ['Đặt lịch', page('services')], ['Gói ưu đãi', page('promotions')], ['Nhắn tư vấn', CHAT],
  ],
  'phong-kham-tam-duc': [
    ['Đặt lịch khám', page('services')], ['Xem lịch hẹn', page('orders')],
    ['Hỏi phòng khám', CHAT],
  ],
  'the-thao': [],
  'linh-kien-dien-tu': [],
  'vai-va-pho': [],
  'gao-dong-que': [],
  'tiem-la-lanh': [['Xem sản phẩm', page('products')], ['Mở giỏ hàng', page('cart')], ['Xem đơn hàng', page('orders')], ['Xem thông tin', page('about')]],
  'tiem-som-mai': [],
  'tiem-vay-may': [],
  'lanh-studio': [],
  'suong-beauty': [],
  ...expectedBanLeA,
  ...expectedBanLeB,
  ...expectedBanLeC,
  ...expectedCauVong,
  'goc-tu-hoc': [
    ['Đặt học thử', page('services')], ['Ưu đãi', page('promotions')], ['Lịch đã đặt', page('orders')], ['Nhắn tư vấn', CHAT],
  ],
  'an-cu': [],
  'song-xanh': [
    ['Giới thiệu', page('about')], ['Xem căn hộ', page('products')], ['Tin dự án', page('news')],
    ['Hẹn xem nhà', CHAT], ['Hỏi về giữ chỗ', CHAT],
  ],
  'dat-lanh': [
    ['Dự án', page('products')], ['Tư vấn Zalo', CHAT], ['Giới thiệu', page('about')],
  ],
  spa: [['Đặt lịch', page('services')], ['Ưu đãi', page('promotions')], ['Giới thiệu', page('about')], ['Tư vấn', CHAT]],
  'thoi-trang': [['Sản phẩm', page('products')], ['Ưu đãi', page('promotions')], ['Đơn hàng', page('orders')], ['Tư vấn', CHAT]],
  'nha-xe-duong-may': [
    ['Xem tuyến', page('services')], ['Lịch đã đặt', page('orders')], ['Ưu đãi', page('promotions')], ['Nhắn nhà xe', CHAT],
  ],
  // Ở đây chưa có id bài nên hai nút giữa mở Tin tức; id thật kiểm ở test 'lối tắt tới một bài viết' và templates.int-spec.
  'truong-ban-mai': [['Thông báo', page('news')], ['Thời khóa biểu', page('news')], ['Thực đơn tuần', page('news')], ['Xin nghỉ', CHAT]],
  fnb: [['Thực đơn', page('products')], ['Ưu đãi', page('promotions')], ['Đơn hàng', page('orders')], ['Nhắn quán', CHAT]],
  'sieu-thi-mini': [['Sản phẩm', page('products')], ['Ưu đãi', page('promotions')], ['Đơn hàng', page('orders')], ['Hỗ trợ', CHAT]],
};

describe('templateConfig – nút thao tác nhanh', () => {
  it.each(TEMPLATES.map((t) => [t.slug, t] as const))('mẫu %s: mỗi nút mở đúng thứ nhãn nói', (slug, t) => {
    const block = templateConfig(t, 'Shop').pages.home.blocks.find((b) => b.type === 'quick_actions');
    const items = (block?.props as { items: { label: string; link: Link }[] } | undefined)?.items ?? [];
    if (EXPECTED[slug]?.length === 0) expect(block).toBeUndefined();
    expect(items.map((i) => [i.label, i.link])).toEqual(EXPECTED[slug]);
  });
});

it('mẫu dùng đủ tùy chọn: khối, băng chuyền, thanh dưới và nút chat đều hợp lệ', () => {
  const config = validateAppConfig(templateConfig({
    ...findTemplate('lanh-studio')!,
    headerVariant: 'h3', bannerVariant: '16:9-peek', promotionVariant: 'vouchers', benefitsVariant: 'grid', miniChat: true,
    benefits: [{ title: 'Đóng gói cẩn thận', icon: 'bag' }],
    partners: { title: 'Thương hiệu', names: ['Mây', 'Sương'] },
    oa: { title: 'Nhận tin ưu đãi', buttonLabel: 'Quan tâm', variant: 'follow' },
    navigation: [
      { page: 'home', label: 'Trang chủ' }, { page: 'products', label: 'Sản phẩm' }, { page: 'promotions', label: 'Ưu đãi' },
      { page: 'cart', label: 'Giỏ hàng' }, { page: 'account', label: 'Cá nhân' },
    ],
    homeOrder: ['header', 'banner', 'promotions', 'benefits', 'partners', 'oa', 'products'],
  }, 'Shop'));
  if (!config.ok) throw new Error(JSON.stringify(config.issues));
  expect(config.config.pages.home.blocks.map(({ type, variant }) => [type, variant])).toEqual([
    ['header', 'h3'], ['banner', '16:9-peek'], ['promotion', 'vouchers'], ['benefits', 'grid'], ['partners', 'row'], ['cta_oa', 'follow'], ['product_grid', 'grid-2'],
  ]);
  expect(config.config.features.miniChat).toBe(true);
  expect(config.config.navigation.items).toHaveLength(5);
});

it('hàng nổi bật lấy đúng món đánh dấu', () => {
  const base = findTemplate('lanh-studio')!;
  const t = { ...base, items: base.items.map((item, i) => ({ ...item, featured: i < 2 })), featured: { title: 'Đang giảm giá' }, homeOrder: ['header', 'featured', 'products'] as const };
  const config = validateAppConfig(templateConfig(t, 'Shop'));
  if (!config.ok) throw new Error(JSON.stringify(config.issues));
  expect(config.config.pages.home.blocks[1]).toMatchObject({ id: 'featured', type: 'product_grid', variant: 'scroll', props: { source: { kind: 'featured' } } });
  expect(templateContent(t).filter(({ data }) => data.featured).map(({ title }) => title)).toEqual(['Đầm linen dáng suông', 'Áo blazer màu be']);
});

it.each(TEMPLATES.filter((t) => t.sells === 'products').map((t) => [t.slug, t] as const))('mẫu %s: món nào cũng có mô tả (S392)', (_slug, t) => {
  expect(t.items.filter((item) => !item.description).map(({ title }) => title)).toEqual([]);
});

it('banner thứ hai nối ngay sau banner đầu, trước danh mục', () => {
  const content = templateContent({ ...findTemplate('lanh-studio')!, moreBanners: ['Túi mới về'] });
  expect(content.slice(0, 3).map(({ kind, title, image }) => [kind, title, image])).toEqual([
    ['banner', 'Nét riêng của nàng', 0], ['banner', 'Túi mới về', 1], ['category', 'Trang phục', 2],
  ]);
});

it('mẫu phòng khám có thời lượng theo dịch vụ và giữ mặc định 60 phút cho Spa', () => {
  const durations = (slug: string) => templateContent(findTemplate(slug)!)
    .filter((entry) => entry.kind === 'service').map((entry) => entry.data.durationMin);
  expect(durations('phong-kham-tam-duc')).toEqual([30, 30, 45, 45]);
  expect(durations('spa')).toEqual([60, 60, 60, 60]);
});

it('khối tin tức dùng tiêu đề riêng khi có và giữ tiêu đề cũ khi thiếu', () => {
  const template = findTemplate('song-xanh')!;
  const title = (t: typeof template) => templateConfig(t, 'Shop').pages.home.blocks.find((block) => block.type === 'news')?.props.title;
  expect(title(template)).toBe('Tin tức dự án');
  expect(title({ ...template, newsTitle: 'Tin sức khỏe' })).toBe('Tin sức khỏe');
});


it('Nắng Ấm dùng đúng thứ tự khối và hai gói dẫn tới dịch vụ', () => {
  const template = findTemplate('phong-kham-nang-am')!;
  const blocks = templateConfig(template, 'Shop').pages.home.blocks;
  expect(blocks.map(({ id }) => id)).toEqual(['header', 'actions', 'banner', 'promotions', 'services', 'cta']);
  expect(blocks[1]).toMatchObject({ variant: 'icon-circle', props: { columns: 3 } });
  expect(blocks[5]?.variant).toBe('banner');
  const promotions = templateContent(template).filter(({ kind }) => kind === 'promotion');
  expect(promotions.map(({ title, image, data }) => [title, image, data.ctaLabel, data.link])).toEqual([
    ['Gói khám sức khỏe định kỳ', 5, 'Xem dịch vụ', page('services')],
    ['Gói đo huyết áp và tư vấn', 6, 'Xem dịch vụ', page('services')],
  ]);
});

it('Lá Non giữ thứ tự khối và gắn hai bài chuẩn bị đi khám với ảnh đã duyệt', () => {
  const template = findTemplate('da-khoa-la-non')!;
  const blocks = templateConfig(template, 'Shop').pages.home.blocks;
  expect(blocks.map(({ id }) => id)).toEqual(['header', 'banner', 'actions', 'services', 'news', 'benefits', 'cta']);
  expect(blocks[0]?.variant).toBe('h2');
  expect(blocks[2]).toMatchObject({ variant: 'icon-circle', props: { columns: 3 } });
  expect(blocks[4]?.props.title).toBe('Tin sức khỏe');
  expect(blocks[6]?.variant).toBe('banner');
  expect(templateContent(template).map(({ kind, title, image }) => [kind, title, image])).toEqual([
    ['banner', 'Chọn giờ khám phù hợp với bạn', 0],
    ['service', 'Khám tổng quát', 1],
    ['service', 'Khám răng', 2],
    ['service', 'Khám mắt', 3],
    ['service', 'Tư vấn dinh dưỡng', 4],
    ['service', 'Tư vấn xét nghiệm', 5],
    ['service', 'Vật lý trị liệu', 6],
    ['post', 'Giấy tờ cần mang khi đi khám', 7],
    ['post', 'Đến trước giờ hẹn bao lâu?', 8],
  ]);
});

it('Trường Cầu Vồng giữ thứ tự khối, thanh dưới và gắn đúng ảnh đã duyệt', () => {
  const template = findTemplate('truong-cau-vong')!;
  const config = templateConfig(template, 'Shop');
  expect(config.pages.home.blocks.map(({ id }) => id)).toEqual(['header', 'banner', 'actions', 'news', 'services', 'promotions', 'benefits', 'cta']);
  expect(config.navigation?.items?.map(({ page }) => page)).toEqual(['home', 'news', 'orders', 'account']);
  const content = templateContent(template);
  expect(content.filter(({ kind }) => kind === 'service').map(({ data }) => [data.price, data.durationMin])).toEqual([[0, 45], [0, 45], [0, 60], [0, 60]]);
  expect(content.map(({ kind, title, image }) => [kind, title, image])).toEqual([
    ['banner', 'Mời bạn đến thăm trường', 0],
    ['banner', 'Tìm lớp hợp với con', 1],
    ['service', 'Thăm lớp mầm non', 2],
    ['service', 'Thăm lớp tiểu học', 3],
    ['service', 'Thăm lớp THCS', 4],
    ['service', 'Thăm lớp THPT', 5],
    ['post', 'Đi thăm trường nên hỏi gì?', 6],
    ['post', 'Một buổi tham quan có gì?', 7],
    ['promotion', 'Anh chị em cùng trường', 8],
    ['promotion', 'Bộ đồ dùng học tập', 9],
  ]);
});

it('Ban Mai: thứ tự khối, thanh dưới ba mục, lối tắt đúng bài và ảnh theo nội dung', () => {
  const template = findTemplate('truong-ban-mai')!;
  const entries = templateContent(template);
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const postIds: PostIds = new Map(entries.filter((e) => e.kind === 'post').map((e) => [e.title, id(e.image)]));
  const config = templateConfig(template, 'Shop', postIds);
  const blocks = config.pages.home.blocks;
  expect(blocks.map((b) => b.id)).toEqual(['header', 'banner', 'actions', 'news', 'services', 'cta']);
  expect(config.navigation.items.map((i) => i.page)).toEqual(['home', 'news', 'account']);
  expect((blocks[2]!.props as { items: { link: Link }[] }).items.map((i) => i.link)).toEqual([page('news'), { kind: 'post', id: id(7) }, { kind: 'post', id: id(8) }, CHAT]);
  expect(entries[0]!.data).toEqual({ link: page('news') });
  expect(entries.map(({ kind, title, image }) => [kind, title, image])).toEqual([
    ['banner', 'Cùng con đến trường', 0],
    ['service', 'Vẽ và tô màu', 1], ['service', 'Cờ vua', 2], ['service', 'Làm quen đàn piano', 3], ['service', 'Bóng rổ', 4],
    ['post', 'Họp phụ huynh đầu học kỳ', 5], ['post', 'Đồ dùng con cần chuẩn bị', 6], ['post', 'Thời khóa biểu', 7], ['post', 'Thực đơn tuần', 8],
  ]);
});

describe('lối tắt tới một bài viết (S440)', () => {
  const base = findTemplate('da-khoa-la-non')!;
  const title = base.news![1]!.title;
  const t = { ...base, actions: [['Giờ hẹn', 'clock', { post: title }], ['Tin sức khỏe', 'news', 'news']] as typeof base.actions };
  const links = (postIds?: PostIds) =>
    (templateConfig(t, 'Shop', postIds).pages.home.blocks.find((b) => b.type === 'quick_actions')!.props as { items: { link: Link }[] }).items.map((i) => i.link);

  it('mở đúng bài theo id của bài', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(links(new Map([[title, id]]))).toEqual([{ kind: 'post', id }, page('news')]);
  });

  it('chưa có id thì mở trang Tin tức, không dẫn tới bài không tồn tại', () => {
    expect(links()).toEqual([page('news'), page('news')]);
  });

  it.each(TEMPLATES.map((x) => [x.slug, x] as const))('mẫu %s: lối tắt chỉ trỏ tới bài có trong mẫu, tên bài không trùng', (_slug, x) => {
    const titles = (x.news ?? []).map((n) => n.title);
    expect(new Set(titles).size).toBe(titles.length);
    for (const [, , to] of x.actions) if (typeof to === 'object') expect(titles).toContain(to.post);
  });
});

it('Góc Tự Học: khóa học là dịch vụ có giá gốc, không có giỏ hàng, ưu đãi mở đúng nơi', () => {
  const template = findTemplate('goc-tu-hoc')!;
  const config = templateConfig(template, 'Shop');
  expect(config.pages.home.blocks.map(({ id }) => id)).toEqual(['header', 'banner', 'actions', 'services', 'promotions', 'news', 'cta']);
  expect(config.navigation?.items.map(({ page: p, label }) => [p, label])).toEqual([
    ['home', 'Trang chủ'], ['services', 'Khóa học'], ['orders', 'Lịch hẹn'], ['account', 'Cá nhân'],
  ]);
  const content = templateContent(template);
  const courses = content.filter(({ kind }) => kind === 'service');
  expect(courses).toHaveLength(6);
  expect(courses.every(({ data }) => (data.originalPrice as number) > (data.price as number))).toBe(true);
  expect(content.filter(({ kind }) => kind === 'promotion').map(({ title, image, data }) => [title, image, data.link])).toEqual([
    ['Buổi học thử', 11, page('services')], ['Rủ bạn cùng học', 12, CHAT],
  ]);
});

describe.each(TEMPLATES.map((t) => [t.slug, t] as const))('ảnh mẫu %s', (slug, template) => {
  const dir = join(__dirname, 'images', slug);
  const images = templateContent(template).map(({ image }) => image);

  it('mỗi mục nội dung có đúng một file ảnh', () => {
    expect(new Set(images).size).toBe(images.length);
    for (const n of images) expect(existsSync(join(dir, `${n}.jpg`))).toBe(true);
  });

  it('credits.json ghi nguồn đúng những ảnh đang dùng', () => {
    const credits = JSON.parse(readFileSync(join(dir, 'credits.json'), 'utf8')) as { images: { file: string }[] };
    expect(credits.images.map(({ file }) => file).sort()).toEqual(images.map((n) => `${n}.jpg`).sort());
  });
});

it('Tủ Đồ có nút chat đứng giữa thanh dưới (S459)', () => {
  const config = AppConfig.parse(templateConfig(findTemplate('tu-do')!, 'Shop'));
  expect(chatInNavCenter(config.navigation, config.features.miniChat)).toBe(true);
});
