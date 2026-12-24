/**
 * Đổi mẫu cho cửa hàng đang có (S169): lấy màu, nền, thứ tự và kiểu khối của mẫu; giữ chữ, ảnh, nút, menu của shop.
 * Mã thuần. `postsImported`: bài viết của mẫu được chép vào shop cùng lúc, nên lối tắt tới bài đó dùng được (S440).
 */
import { BLOCK_DEFINITIONS, chatInNavCenter, isBlockType, type AppConfig, type BuiltinIcon, type Link, type RawBlock } from '@saas/schema';

export type ContentCounts = Record<'product' | 'service' | 'category' | 'banner' | 'promotion' | 'post', { total: number; visible: number }>;

const MAX_BLOCKS = 50;
type Goods = 'product_grid' | 'service_grid';
const isGoods = (type: string): type is Goods => type === 'product_grid' || type === 'service_grid';

/** Nội dung mà khối cần để không hiện ô trống. Khối không có ở đây thì không phụ thuộc nội dung. */
const NEEDS: Record<string, keyof ContentCounts> = {
  product_grid: 'product',
  service_grid: 'service',
  category_grid: 'category',
  banner: 'banner',
  promotion: 'promotion',
  news: 'post',
};
/** Tiêu đề mẫu viết cho hàng của mẫu ("Danh mục linh kiện"), nên khối thêm mới dùng chữ chung. */
const PLAIN_TITLE: Record<string, string> = { product_grid: 'Sản phẩm', service_grid: 'Dịch vụ', category_grid: 'Danh mục', promotion: 'Ưu đãi', news: 'Tin tức' };
/** Lời mời của mẫu viết riêng cho ngành của mẫu ("Nhắn phòng khám để hỏi giờ khám"), nên khối thêm mới dùng lời hợp mọi ngành (S284). */
const PLAIN_CTA = { title: 'Bạn cần hỏi thêm?', subtitle: 'Nhắn cửa hàng để được tư vấn.', buttonLabel: 'Chat Zalo', link: { kind: 'chat_oa' } };
/** Thẻ Zalo OA: tên là tên cửa hàng, bỏ lời mời viết cho ngành của mẫu (S372). */
const plainOa = (shopName: string, chat: boolean) => ({ title: shopName, subtitle: 'Official Account', buttonLabel: chat ? 'Chat Zalo' : 'Quan tâm', action: chat ? 'chat' : 'follow' });
/**
 * Nhãn lối tắt theo trang mở ra, thay nhãn theo ngành của mẫu ("Dự án", "Thực đơn") (S285).
 * Trang không có ở đây thì không thêm nút: Giới thiệu của shop có thể chưa viết gì (S276).
 */
const PLAIN_ACTION: Record<string, [label: string, icon: BuiltinIcon]> = {
  products: ['Sản phẩm', 'grid'],
  services: ['Dịch vụ', 'calendar'],
  promotions: ['Ưu đãi', 'percent'],
  news: ['Tin tức', 'news'],
  cart: ['Giỏ hàng', 'bag'],
  orders: ['Đơn hàng', 'clipboard'],
  chat_oa: ['Tư vấn', 'message'],
};
/** Hàng lối tắt có ít nhất 3 cột; ít nút hơn thì lệch một bên. */
const MIN_ACTIONS = 3;

export function applyTemplate(current: AppConfig, template: AppConfig, counts: ContentCounts, shopName: string, postsImported = false): AppConfig {
  const empty = !counts.product.total && !counts.service.total;
  const templateGoods: Goods = template.pages.home.blocks.some((b) => b.type === 'service_grid') ? 'service_grid' : 'product_grid';
  const goods: Goods =
    empty || (counts.product.total && counts.service.total) ? templateGoods : counts.service.total ? 'service_grid' : 'product_grid';
  const sameKind = goods === templateGoods;

  // Shop chưa có hàng: lưới hàng khác loại chỉ là khung chờ, bỏ để không còn hai khung trống.
  const mine = current.pages.home.blocks.filter((b) => !(empty && isGoods(b.type) && b.type !== goods));
  const used = new Set<RawBlock>();
  const ids = new Set(mine.map((b) => b.id));
  const result: RawBlock[] = [];

  for (const slot of template.pages.home.blocks) {
    // Hàng nổi bật chỉ có hàng khi chủ shop đánh dấu từng món; đưa sang shop đang có thì khách thấy khung trống.
    if (slot.type === 'product_grid' && (slot.props.source as { kind?: string } | undefined)?.kind === 'featured') continue;
    const type = isGoods(slot.type) ? goods : slot.type;
    const free = mine.filter((b) => b.type === type && !used.has(b));
    const own = free.find((b) => !b.hidden) ?? free[0];
    if (own) {
      used.add(own);
      // Tỉ lệ banner đi theo ảnh của shop: đổi tỉ lệ thì ảnh bị cắt khác đi.
      result.push({ ...plainColors(own), variant: type === 'banner' || !hasVariant(type, slot.variant) ? own.variant : slot.variant });
      continue;
    }
    if (ids.size >= MAX_BLOCKS) continue;
    const added = newBlock(slot, type);
    if (added) {
      ids.add(added.id);
      result.push(added);
    }
  }

  // Khối mẫu không có: không xóa, đứng ngay sau khối vốn đứng trước nó.
  mine.forEach((b, i) => {
    if (used.has(b)) return;
    const before = i > 0 ? result.findIndex((r) => r.id === mine[i - 1]!.id) : -1;
    result.splice(before + 1, 0, plainColors(b));
  });

  const { style: _style, ...menu } = empty ? template.navigation : current.navigation;
  const navigation = { ...menu, ...(template.navigation.style ? { style: template.navigation.style } : {}) };
  // Mẫu có nút chat đứng giữa thanh menu: bật chat để kiểu thanh đó còn nút giữa. Không tắt chat của shop (S459).
  const chat = template.features.miniChat && chatInNavCenter(navigation, true);
  return {
    ...current,
    ...(chat ? { features: { ...current.features, miniChat: true } } : {}),
    theme: { ...template.theme, ...(current.theme.logoUrl ? { logoUrl: current.theme.logoUrl } : {}) },
    navigation,
    pages: { home: { background: template.pages.home.background, blocks: result } },
  };

  /** Mỗi đích một nút, không dẫn tới trang trống; thiếu nút thì bù trang Đơn hàng hoặc Lịch hẹn, trang này luôn dùng được. */
  function plainActions(items: { link: Link }[]) {
    const targets = new Set(items.map(({ link }) => (link.kind === 'page' ? link.page : link.kind)));
    if (!counts.promotion.visible) targets.delete('promotions');
    if (!counts.post.visible) targets.delete('news');
    const usable = [...targets].filter((to) => PLAIN_ACTION[to]);
    if (usable.length < MIN_ACTIONS && !usable.includes('orders')) usable.push('orders');
    return usable.map((to) => {
      const [label, icon] = PLAIN_ACTION[to]!;
      const link = to === 'chat_oa' ? { kind: to } : { kind: 'page', page: to };
      return { label: to === 'orders' && goods === 'service_grid' ? 'Lịch hẹn' : label, icon, link, hidden: false };
    });
  }

  /** Không nhập nội dung demo thì shop không có bài viết của mẫu, lối tắt tới bài đó sẽ mở trang trống: bỏ, và bù Lịch hẹn hoặc Đơn hàng nếu còn quá ít nút (S440). */
  function withoutPosts(props: Record<string, unknown>): Record<string, unknown> {
    const all = props.items as { link: Link }[];
    const items = all.filter(({ link }) => link.kind !== 'post');
    if (items.length === all.length) return props;
    if (items.length < MIN_ACTIONS && !items.some(({ link }) => link.kind === 'page' && link.page === 'orders')) items.push(orders());
    return { ...props, items, columns: Math.max(MIN_ACTIONS, Math.min(props.columns as number, items.length)) };
  }

  function orders() {
    const [label, icon] = PLAIN_ACTION.orders!;
    return { label: goods === 'service_grid' ? 'Lịch hẹn' : label, icon, link: { kind: 'page' as const, page: 'orders' as const }, hidden: false };
  }

  function newBlock(slot: RawBlock, type: string): RawBlock | null {
    const need = NEEDS[type];
    if (!empty && need && !counts[need].visible) return null;
    if (!empty && type === 'quick_actions' && !sameKind) return null;
    // Cả khối là chữ theo ngành của mẫu, không có chữ chung thay được. So loại hàng là chưa đủ: mẫu nhà đất cũng bán "sản phẩm" (S284).
    // Thương hiệu của mẫu không phải thương hiệu shop đang bán (S372).
    if (!empty && (type === 'benefits' || type === 'partners')) return null;
    let props: Record<string, unknown> = structuredClone(slot.props);
    if (type === 'header') props = empty ? { ...props, title: shopName } : { title: shopName };
    else if (PLAIN_TITLE[type] && !empty) props.title = PLAIN_TITLE[type];
    if (type === 'cta' && !empty) props = { ...PLAIN_CTA, ...(props.style ? { style: props.style } : {}) };
    if (type === 'cta_oa' && !empty) props = { ...plainOa(shopName, slot.variant === 'chat' || props.action === 'chat'), ...(props.style ? { style: props.style } : {}) };
    if (type === 'quick_actions') props = empty ? (postsImported ? props : withoutPosts(props)) : { ...props, items: plainActions(props.items as { link: Link }[]) };
    // Lưới sản phẩm và lưới dịch vụ dùng chung `title`, `source`; phần riêng của loại kia phải bỏ.
    if (type !== slot.type) props = { title: props.title, source: props.source };
    const variant = hasVariant(type, slot.variant) ? slot.variant : 'grid-2';
    return { id: freeId(slot.id, ids), type, variant, hidden: false, props };
  }
}

/** Bài demo của lần đổi mẫu trước bị xóa: liên kết tới bài đó theo sang bài mới (`to`), không có bài mới thì mở trang Tin tức. */
export function relinkPosts<T>(value: T, to: ReadonlyMap<string, string | undefined>): T {
  if (Array.isArray(value)) return value.map((v) => relinkPosts(v, to)) as T;
  if (!value || typeof value !== 'object') return value;
  const { kind, id } = value as { kind?: unknown; id?: unknown };
  if (kind === 'post' && typeof id === 'string' && to.has(id)) {
    const next = to.get(id);
    return (next ? { kind, id: next } : { kind: 'page', page: 'news' }) as T;
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, relinkPosts(v, to)])) as T;
}

const hasVariant = (type: string, variant: string) => isBlockType(type) && (BLOCK_DEFINITIONS[type].variants as readonly string[]).includes(variant);

/** Bỏ màu riêng của khối để không chọi màu mẫu. Khối có ảnh nền thì giữ cả màu, vì chữ chọn theo ảnh. */
function plainColors(b: RawBlock): RawBlock {
  const style = b.props.style as Record<string, unknown> | undefined;
  if (!style || style.backgroundImage) return b;
  const { titleColor: _t, accentColor: _a, background: _b, backgroundTo: _c, ...keep } = style;
  const { style: _style, ...props } = b.props;
  return { ...b, props: Object.keys(keep).length ? { ...props, style: keep } : props };
}

function freeId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  let n = 1;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
