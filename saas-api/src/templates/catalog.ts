/**
 * Mẫu cửa hàng. Tên cửa hàng, món hàng và giá đều tự đặt để minh họa. Ảnh chụp nằm ở images/<slug>/<n>.jpg,
 * theo thứ tự nội dung của mẫu; nguồn và giấy phép ghi ở credits.json cùng thư mục.
 * Không dùng ảnh, logo hay tên mẫu lấy từ nền tảng cạnh tranh.
 */
import type { AppConfigInput, BuiltinIcon, ContentKind, Link, SystemPage } from '@saas/schema';

/** Đích bắt buộc khai: nhãn hứa gì thì nút mở đúng thứ đó (S159). `chat_oa` là chat với Zalo OA của shop. */
type Action = [label: string, icon: BuiltinIcon, to: SystemPage | 'chat_oa'];
type Item = { title: string; price: number; originalPrice?: number; category?: string };

export interface TemplateDef {
  slug: string;
  name: string;
  industry: string;
  summary: string;
  color: string;
  background: string;
  tagline: string;
  search: string;
  sells: 'services' | 'products';
  categories: string[];
  items: Item[];
  actions: Action[];
  banner: string;
  promotion: { title: string; label: string; highlight: string };
}

export const TEMPLATES: readonly TemplateDef[] = [
  {
    slug: 'spa', name: 'Mộc Hương Spa', industry: 'Spa / Salon',
    summary: 'Giới thiệu dịch vụ, nhận đặt lịch theo giờ và gửi ưu đãi cho khách quen.',
    color: '#8a3b5c', background: '#faf3f6', tagline: 'Thư giãn giữa phố', search: 'Tìm dịch vụ',
    sells: 'services', categories: [],
    items: [
      { title: 'Massage cổ vai gáy', price: 320000, originalPrice: 400000 },
      { title: 'Chăm sóc da chuyên sâu', price: 380000 },
      { title: 'Gội đầu thảo dược', price: 150000 },
      { title: 'Massage đá nóng', price: 450000 },
    ],
    actions: [['Đặt lịch', 'calendar', 'services'], ['Ưu đãi', 'percent', 'promotions'], ['Giới thiệu', 'leaf', 'about'], ['Tư vấn', 'message', 'chat_oa']],
    banner: 'Giảm 20% cho lần đặt đầu',
    promotion: { title: 'Gói thư giãn đôi', label: 'Ưu đãi', highlight: '25%' },
  },
  {
    slug: 'thoi-trang', name: 'Nắng Boutique', industry: 'Thời trang',
    summary: 'Trưng bày sản phẩm theo danh mục, nhận đơn giao tận nơi và chuyển khoản.',
    color: '#2f4858', background: '#f6f7f8', tagline: 'Mặc đẹp mỗi ngày', search: 'Tìm váy, áo, phụ kiện',
    sells: 'products', categories: ['Váy', 'Áo', 'Quần', 'Phụ kiện'],
    items: [
      { title: 'Váy linen dáng suông', price: 420000, originalPrice: 520000, category: 'Váy' },
      { title: 'Áo sơ mi linen cổ trụ', price: 350000, category: 'Áo' },
      { title: 'Quần ống rộng', price: 390000, category: 'Quần' },
      { title: 'Túi cói đan tay', price: 260000, category: 'Phụ kiện' },
    ],
    actions: [['Sản phẩm', 'grid', 'products'], ['Ưu đãi', 'percent', 'promotions'], ['Đơn hàng', 'clipboard', 'orders'], ['Tư vấn', 'message', 'chat_oa']],
    banner: 'Bộ sưu tập cuối năm',
    promotion: { title: 'Mua 2 giảm thêm', label: 'Chỉ tuần này', highlight: '10%' },
  },
  {
    slug: 'fnb', name: 'Bếp Góc Phố', industry: 'F&B',
    summary: 'Thực đơn có ảnh, giỏ hàng gọi món và thông báo đơn mới cho quán.',
    color: '#b4451f', background: '#fff7f2', tagline: 'Nóng hổi, giao nhanh', search: 'Tìm món',
    sells: 'products', categories: ['Cơm', 'Bún phở', 'Đồ uống', 'Ăn vặt'],
    items: [
      { title: 'Cơm gà nướng mật ong', price: 55000, category: 'Cơm' },
      { title: 'Bún bò đặc biệt', price: 60000, originalPrice: 70000, category: 'Bún phở' },
      { title: 'Trà đào cam sả', price: 35000, category: 'Đồ uống' },
      { title: 'Nem rán giòn', price: 45000, category: 'Ăn vặt' },
    ],
    actions: [['Thực đơn', 'grid', 'products'], ['Ưu đãi', 'gift', 'promotions'], ['Đơn hàng', 'clipboard', 'orders'], ['Nhắn quán', 'message', 'chat_oa']],
    banner: 'Combo trưa từ 59K',
    promotion: { title: 'Miễn phí giao hàng', label: 'Đơn từ 150K', highlight: '0đ' },
  },
  {
    slug: 'sieu-thi-mini', name: 'Chợ Xanh Mini', industry: 'Siêu thị',
    summary: 'Nhiều danh mục hàng thiết yếu, đặt giao trong ngày, trả khi nhận.',
    color: '#1f7a4d', background: '#f3faf6', tagline: 'Tươi mỗi sáng', search: 'Tìm rau, gạo, sữa',
    sells: 'products', categories: ['Rau củ', 'Thịt cá', 'Đồ khô', 'Sữa'],
    items: [
      { title: 'Rau cải thìa 500g', price: 18000, category: 'Rau củ' },
      { title: 'Gạo thơm túi 5kg', price: 135000, originalPrice: 150000, category: 'Đồ khô' },
      { title: 'Sữa tươi chai 1 lít', price: 32000, category: 'Sữa' },
      { title: 'Trứng gà 10 quả', price: 34000, category: 'Thịt cá' },
    ],
    actions: [['Sản phẩm', 'grid', 'products'], ['Ưu đãi', 'percent', 'promotions'], ['Đơn hàng', 'clipboard', 'orders'], ['Hỗ trợ', 'headset', 'chat_oa']],
    banner: 'Rau củ giảm đến 30%',
    promotion: { title: 'Voucher đi chợ', label: 'Thành viên mới', highlight: '20K' },
  },
];

export const findTemplate = (slug: string) => TEMPLATES.find((t) => t.slug === slug);

export function templateConfig(t: TemplateDef, shopName: string): AppConfigInput {
  const services = t.sells === 'services';
  return {
    schemaVersion: 1,
    theme: { primaryColor: t.color, radius: 14 },
    navigation: {
      items: [
        { page: 'home', label: 'Trang chủ' },
        { page: t.sells, label: services ? 'Dịch vụ' : 'Sản phẩm' },
        services ? { page: 'orders', label: 'Lịch hẹn' } : { page: 'cart', label: 'Giỏ hàng' },
        { page: 'account', label: 'Cá nhân' },
      ],
    },
    pages: {
      home: {
        background: { kind: 'color', color: t.background },
        blocks: [
          { id: 'header', type: 'header', variant: 'h1', props: { title: shopName, subtitle: t.tagline, searchPlaceholder: t.search } },
          { id: 'banner', type: 'banner', variant: '16:9', props: {} },
          {
            id: 'actions', type: 'quick_actions', variant: 'icon-circle',
            props: { columns: 4, items: t.actions.map(([label, icon, to]) => ({ label, icon, link: to === 'chat_oa' ? { kind: to } : { kind: 'page' as const, page: to } })) },
          },
          ...(t.categories.length ? [{ id: 'categories', type: 'category_grid' as const, variant: 'scroll', props: { title: 'Danh mục' } }] : []),
          services
            ? { id: 'services', type: 'service_grid', variant: 'grid-2', props: { title: 'Dịch vụ nổi bật', source: { kind: 'latest', limit: 4 } } }
            : { id: 'products', type: 'product_grid', variant: 'grid-2', props: { title: 'Sản phẩm bán chạy', source: { kind: 'latest', limit: 4 } } },
          { id: 'promotions', type: 'promotion', variant: 'cards', props: { title: 'Ưu đãi', limit: 3 } },
        ],
      },
    },
  };
}

export interface TemplateEntry {
  kind: ContentKind;
  title: string;
  data: Record<string, unknown>;
  /** Số thứ tự ảnh trong mẫu; cũng là địa chỉ ảnh xem trước. */
  image: number;
  sortOrder: number;
  /** Tên danh mục chứa (sản phẩm). Danh mục luôn đứng trước sản phẩm trong danh sách. */
  category?: string;
}

/** Nội dung mẫu: dùng chung cho xem trước và khi sao chép vào cửa hàng. */
export function templateContent(t: TemplateDef): TemplateEntry[] {
  const main: Link = { kind: 'page', page: t.sells };
  const out: Omit<TemplateEntry, 'image'>[] = [
    { kind: 'banner', title: t.banner, data: { link: main }, sortOrder: 0 },
    ...t.categories.map((title, i) => ({ kind: 'category' as const, title, data: {}, sortOrder: i })),
    ...t.items.map((item, i) => ({
      kind: t.sells === 'services' ? ('service' as const) : ('product' as const),
      title: item.title,
      data: {
        price: item.price,
        ...(item.originalPrice ? { originalPrice: item.originalPrice } : {}),
        ...(t.sells === 'services' ? { durationMin: 60 } : {}),
      },
      sortOrder: i,
      ...(item.category ? { category: item.category } : {}),
    })),
    {
      kind: 'promotion',
      title: t.promotion.title,
      data: { label: t.promotion.label, highlight: t.promotion.highlight, ctaLabel: 'Xem ngay', link: main },
      sortOrder: 0,
    },
  ];
  return out.map((e, image) => ({ ...e, image }));
}
