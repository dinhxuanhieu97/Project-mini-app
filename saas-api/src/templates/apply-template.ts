/**
 * Đổi mẫu cho cửa hàng đang có (S169): lấy màu, nền, thứ tự và kiểu khối của mẫu; giữ chữ, ảnh, nút, menu của shop.
 * Mã thuần. Xem thử và đổi thật cùng dùng hàm này nên luôn ra một kết quả.
 */
import { BLOCK_DEFINITIONS, isBlockType, type AppConfig, type RawBlock } from '@saas/schema';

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
const PLAIN_TITLE: Record<string, string> = { product_grid: 'Sản phẩm', service_grid: 'Dịch vụ', category_grid: 'Danh mục', promotion: 'Ưu đãi' };

export function applyTemplate(current: AppConfig, template: AppConfig, counts: ContentCounts, shopName: string): AppConfig {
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
  return {
    ...current,
    theme: { ...template.theme, ...(current.theme.logoUrl ? { logoUrl: current.theme.logoUrl } : {}) },
    navigation: { ...menu, ...(template.navigation.style ? { style: template.navigation.style } : {}) },
    pages: { home: { background: template.pages.home.background, blocks: result } },
  };

  function newBlock(slot: RawBlock, type: string): RawBlock | null {
    const need = NEEDS[type];
    if (!empty && need && !counts[need].visible) return null;
    if (!empty && type === 'quick_actions' && !sameKind) return null;
    let props: Record<string, unknown> = structuredClone(slot.props);
    if (type === 'header') props = empty ? { ...props, title: shopName } : { title: shopName };
    else if (PLAIN_TITLE[type] && !empty) props.title = PLAIN_TITLE[type];
    if (type === 'quick_actions' && !empty) {
      // Không thêm nút dẫn tới trang trống.
      const items = (props.items as { link: { kind: string; page?: string } }[]).filter(({ link }) => (
        (link.page !== 'promotions' || counts.promotion.visible) &&
        (link.page !== 'news' || counts.post.visible)
      ));
      if (!items.length) return null;
      props.items = items;
    }
    // Lưới sản phẩm và lưới dịch vụ dùng chung `title`, `source`; phần riêng của loại kia phải bỏ.
    if (type !== slot.type) props = { title: props.title, source: props.source };
    const variant = hasVariant(type, slot.variant) ? slot.variant : 'grid-2';
    return { id: freeId(slot.id, ids), type, variant, hidden: false, props };
  }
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
