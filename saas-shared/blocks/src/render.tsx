import { chatInNavCenter, hasNavCenter, navCenter, type AppConfig, type BlockProps, type BlockType, type BuiltinIcon, type RawBlock, type SystemPage } from '@saas/schema';
import { Fragment, type CSSProperties, type ReactElement } from 'react';
import {
  BannerBlock,
  BenefitsBlock,
  BlockContext,
  CategoryGridBlock,
  ContentFailed,
  CtaBlock,
  CtaOaBlock,
  HeaderBlock,
  MembershipBlock,
  NewsBlock,
  PartnersBlock,
  ProductGridBlock,
  PromotionBlock,
  QuickActionsBlock,
  ServiceGridBlock,
  shadowCss,
} from './blocks';
import { BlockBoundary } from './boundary';
import { pickProducts } from './data';
import { Icon, type SolidIcon } from './icons';

type Renderer = (variant: string, props: Record<string, unknown>, ctx: BlockContext) => ReactElement;
const as = <K extends BlockType>(p: Record<string, unknown>) => p as unknown as BlockProps<K>;

/** Sổ component: mỗi loại khối trong BLOCK_DEFINITIONS có đúng một renderer. */
export const BLOCK_RENDERERS: Record<BlockType, Renderer> = {
  header: (v, p, c) => <HeaderBlock variant={v} props={as<'header'>(p)} logo={c.data?.profile?.logoUrl} onSearch={c.onSearch} />,
  banner: (v, p, c) => <BannerBlock variant={v} props={as<'banner'>(p)} ctx={c} />,
  quick_actions: (v, p, c) => <QuickActionsBlock variant={v} props={as<'quick_actions'>(p)} ctx={c} />,
  category_grid: (v, p, c) => <CategoryGridBlock variant={v} props={as<'category_grid'>(p)} ctx={c} />,
  product_grid: (v, p, c) => <ProductGridBlock variant={v} props={as<'product_grid'>(p)} ctx={c} />,
  service_grid: (v, p, c) => <ServiceGridBlock variant={v} props={as<'service_grid'>(p)} ctx={c} />,
  promotion: (v, p, c) => <PromotionBlock variant={v} props={as<'promotion'>(p)} ctx={c} />,
  cta_oa: (v, p, c) => <CtaOaBlock variant={v} props={as<'cta_oa'>(p)} ctx={c} />,
  news: (v, p, c) => <NewsBlock variant={v} props={as<'news'>(p)} ctx={c} />,
  benefits: (v, p) => <BenefitsBlock variant={v} props={as<'benefits'>(p)} />,
  partners: (v, p) => <PartnersBlock variant={v} props={as<'partners'>(p)} />,
  cta: (v, p, c) => <CtaBlock variant={v} props={as<'cta'>(p)} ctx={c} />,
  membership: (v, p, c) => <MembershipBlock variant={v} props={as<'membership'>(p)} ctx={c} />,
};

/**
 * Khối không có gì cho khách xem: đã tải xong nội dung mà danh sách của khối rỗng (S374).
 * Chưa tải xong thì vẫn vẽ khung chờ.
 */
function nothingToShow({ type, props }: RawBlock, data: BlockContext['data']): boolean {
  switch (type) {
    case 'banner':
      return data?.banners?.length === 0;
    case 'category_grid':
      return data?.categories?.length === 0;
    case 'promotion':
      return data?.promotions?.length === 0;
    case 'news':
      return data?.news?.length === 0;
    case 'product_grid':
      return !!data?.products && !pickProducts(data, as<'product_grid'>(props).source).length;
    case 'service_grid':
      return data?.services?.length === 0;
    default:
      return false;
  }
}

/**
 * Vẽ một khối. Đầu vào phải là config đã qua validateAppConfig (props đã kiểm và điền mặc định);
 * loại khối lạ thì bỏ qua thay vì làm hỏng cả trang.
 */
export function Block({ block, ctx, keepEmpty = false }: { block: RawBlock; ctx: BlockContext; keepEmpty?: boolean }) {
  if (block.hidden) return null;
  const render = (BLOCK_RENDERERS as Record<string, Renderer | undefined>)[block.type];
  if (!render) return null;
  if (!ctx.preview && !keepEmpty && nothingToShow(block, ctx.data)) return null;
  const membership = block.type === 'membership';
  const sample = membership && (ctx.preview === 'picker' || (ctx.preview === 'builder' && ctx.data?.membership === undefined));
  if (membership && !sample && ctx.data?.membership === undefined) return null;
  const renderContext = sample
    ? { ...ctx, data: { ...ctx.data, membership: { tierName: 'Hạng Bạc', points: 2450, nextTierName: 'Vàng', nextTierPoints: 5000 } } }
    : ctx;
  return (
    <BlockBoundary blockId={block.id} watch={[block, ctx.data]}>
      <div data-block-id={block.id} data-member-sample={sample && ctx.preview === 'builder' ? true : undefined}>
        {sample && ctx.preview === 'picker' && <p className="blk-member-sample__label">Mẫu</p>}
        {sample && ctx.preview === 'builder' ? (
          <>
            <div className="blk-member-sample--muted">{render(block.variant, block.props, renderContext)}</div>
            <p className="blk-member-sample__label">Khách chưa thấy thẻ này vì cửa hàng chưa có tích điểm</p>
          </>
        ) : render(block.variant, block.props, renderContext)}
      </div>
    </BlockBoundary>
  );
}

/** Biến theme thành CSS variables để mọi khối dùng chung. */
export function themeVars(theme: AppConfig['theme']): CSSProperties {
  return {
    '--blk-primary': theme.primaryColor,
    '--blk-text': theme.textColor,
    '--blk-bg': theme.backgroundColor,
    '--blk-radius': `${theme.radius}px`,
  } as CSSProperties;
}

function backgroundStyle(bg: AppConfig['pages']['home']['background']): CSSProperties {
  switch (bg.kind) {
    case 'color':
      return { background: bg.color };
    case 'gradient':
      return { background: `linear-gradient(180deg, ${bg.from}, ${bg.to})` };
    case 'image':
      return { backgroundImage: `url("${encodeURI(bg.url)}")`, backgroundSize: 'cover', backgroundPosition: 'top center' };
    case 'none':
      return {};
  }
}

/** Khối lấy nội dung của shop; các khối còn lại vẽ được chỉ từ cấu hình. */
const CONTENT_BLOCKS: readonly string[] = ['banner', 'category_grid', 'product_grid', 'service_grid', 'promotion', 'news'] satisfies BlockType[];

export function HomePage({ config, ctx }: { config: AppConfig; ctx: BlockContext }) {
  const failed = ctx.contentState === 'failed' && !ctx.data;
  const needsContent = (b: RawBlock) => !b.hidden && CONTENT_BLOCKS.includes(b.type);
  const firstLost = failed ? config.pages.home.blocks.find(needsContent) : undefined;
  // Không lưới hàng nào có món thì giữ lưới đầu tiên để nói với khách, thay vì một trang trắng (S391).
  const goods = config.pages.home.blocks.filter((b) => !b.hidden && (b.type === 'product_grid' || b.type === 'service_grid'));
  // Shop có hàng mà lưới chỉ lọc ra rỗng (chưa đánh dấu món nổi bật) thì không báo "đang cập nhật".
  const none = (b: RawBlock) => (b.type === 'service_grid' ? ctx.data?.services : ctx.data?.products)?.length === 0;
  const soon = goods.every((b) => nothingToShow(b, ctx.data)) ? goods.find(none) : undefined;
  return (
    <main className="blk-page" aria-busy={ctx.contentState === 'loading' || undefined} style={backgroundStyle(config.pages.home.background)}>
      {config.pages.home.blocks.map((b) =>
        b === firstLost ? (
          <ContentFailed key={b.id} onRetry={ctx.onRetry} />
        ) : failed && needsContent(b) ? null : (
          <Block key={b.id} block={b} ctx={ctx} keepEmpty={b === soon} />
        ),
      )}
    </main>
  );
}

const NAV_ICON: Record<SystemPage, SolidIcon> = {
  home: 'home',
  products: 'bag',
  services: 'sparkle',
  news: 'news',
  cart: 'cart',
  account: 'user',
  promotions: 'percent',
  branches: 'pin',
  orders: 'clipboard',
  about: 'message',
  feedback: 'chat',
  lookup: 'search',
};

/** Nút chat nổi, đặt ngay trên thanh menu. Nơi dùng quyết định khi nào hiện. */
export function ChatBubble({ onClick }: { onClick: () => void }) {
  return (
    <div className="blk-fab">
      <button type="button" className="blk-fab__button" aria-label="Chat với cửa hàng" onClick={onClick}>
        <Icon name="chat" size={24} />
      </button>
    </div>
  );
}

/** Chỉ gắn những gì chủ shop đã chọn; còn lại để blocks.css lo. */
function navStyle(s: AppConfig['navigation']['style'], notched: boolean): CSSProperties | undefined {
  if (!s) return undefined;
  const px = (n: number | undefined) => (n === undefined ? undefined : `${n}px`);
  // Thanh lõm vẽ nền ở lớp riêng để khoét được, nên viền và bóng hình chữ nhật không dùng được.
  const frame: Record<string, string | undefined> = notched
    ? { '--nav-radius': px(s.radius), '--nav-margin': px(s.margin) }
    : {
        background: s.background,
        borderRadius: px(s.radius),
        margin: px(s.margin),
        border: s.border === undefined ? undefined : s.border ? '1px solid var(--blk-border)' : 'none',
        boxShadow: shadowCss(s.shadow),
      };
  return {
    ...frame,
    '--nav-bg': s.background,
    '--nav-icon': px(s.iconSize),
    '--nav-color': s.color,
    '--nav-active': s.activeColor,
    '--nav-active-bg': s.activeBackground,
    '--nav-item-radius': px(s.activeRadius),
    '--nav-label': px(s.labelSize),
  } as CSSProperties;
}

export function BottomNav({
  navigation,
  current,
  onSelect,
  badges,
  onChat,
}: {
  navigation: AppConfig['navigation'];
  current: SystemPage;
  onSelect: (page: SystemPage) => void;
  /** Số hiện trên biểu tượng, ví dụ số món trong giỏ. */
  badges?: Partial<Record<SystemPage, number>>;
  /** Có thì thanh kiểu nút giữa với số mục chẵn đặt nút chat vào giữa (S459). */
  onChat?: () => void;
}) {
  const look = navigation.style;
  const center = navCenter(navigation);
  const chatAt = chatInNavCenter(navigation, !!onChat) ? navigation.items.length / 2 : null;
  // Số mục chẵn mà không có nút chat thì không có gì ở giữa: vẽ như thanh thường, không bỏ trống chỗ khoét.
  const shape = hasNavCenter(look) && center === null && chatAt === null ? undefined : look?.shape;
  return (
    <nav className={shape ? `blk-nav blk-nav--${shape}` : 'blk-nav'} aria-label="Điều hướng chính" style={navStyle(look, shape === 'notch')}>
      {navigation.items.map((item, i) => (
        <Fragment key={item.page}>
        {i === chatAt && (
          <button type="button" className="blk-nav__item blk-nav__item--center blk-nav__item--chat" aria-label="Chat với cửa hàng" onClick={onChat}>
            <span className="blk-nav__icon-wrap">
              <Icon name="chat" size={24} className="blk-nav__icon" />
            </span>
          </button>
        )}
        <button
          type="button"
          className={`blk-nav__item${item.page === current ? ' blk-nav__item--active' : ''}${i === center ? ' blk-nav__item--center' : ''}`}
          aria-current={item.page === current ? 'page' : undefined}
          aria-label={badges?.[item.page] ? `${item.label}, ${badges[item.page]} món` : item.label}
          onClick={() => onSelect(item.page)}
        >
          <span className="blk-nav__icon-wrap">
            <Icon name={NAV_ICON[item.page]} size={look?.iconSize ?? 20} className="blk-nav__icon" solid={shape === 'solid' && item.page === current} />
            {!!badges?.[item.page] && <span className="blk-count" aria-hidden="true">{badges[item.page]}</span>}
          </span>
          {navigation.showLabels && <span className="blk-nav__label">{item.label}</span>}
        </button>
        </Fragment>
      ))}
    </nav>
  );
}
