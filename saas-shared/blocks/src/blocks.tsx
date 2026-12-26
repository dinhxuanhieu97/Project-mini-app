import type { BlockProps, BuiltinIcon, Link, SystemPage, ShadowLevel } from '@saas/schema';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { CONTACT_PRICE, LOW_STOCK, formatCount, formatVnd, pickProducts, stockLeft, type BlockData, type ProductData } from './data';
import { Icon } from './icons';

/** Ngữ cảnh chung mà runtime (và khung xem trước của Builder) truyền cho mọi khối. */
export interface BlockContext {
  /** Điều hướng trong app. Không có liên kết ra website ngoài (ADR-001). */
  onNavigate: (link: Link) => void;
  /** Nội dung từ CMS. Thiếu thì khối vẽ khung chờ. */
  data?: BlockData;
  /** Khi chưa có `data`: đang tải hay tải lỗi (S445). Bỏ trống = nơi dùng không tải nội dung (Portal). */
  contentState?: 'loading' | 'failed';
  /** Nút Thử lại của Trang chủ khi tải nội dung bị lỗi. */
  onRetry?: () => void;
  preview?: 'builder' | 'picker';
  /** Có thì thẻ sản phẩm hiện nút thêm vào giỏ. */
  onAddToCart?: (productId: string) => void;
  /** Có thì nút "Đặt ngay" đi thẳng tới đặt lịch; bấm ảnh hay thẻ vẫn mở trang chi tiết. */
  onBook?: (serviceId: string) => void;
  /** Có thì ô tìm ở đầu trang bấm được và mở trang Tìm kiếm. */
  onSearch?: () => void;
  /** Có thì cửa hàng chưa có hàng hiện nút nhắn hỏi; chỉ truyền khi cửa hàng đã nối Zalo OA (S391). */
  onAsk?: () => void;
}

type Style = NonNullable<BlockProps<'news'>['style']>;

const px = (n: number | undefined) => (n === undefined ? undefined : `${n}px`);

export function shadowCss(level: ShadowLevel | undefined): string | undefined {
  return level === undefined ? undefined : level === 'none' ? 'none' : `var(--blk-shadow-${level})`;
}

/** Kiểu riêng của chủ shop đè lên kiểu mặc định của biến thể. */
function boxStyle(s?: Style): CSSProperties {
  const gradient = s?.backgroundTo ? `linear-gradient(180deg, ${s.background ?? 'var(--blk-bg)'}, ${s.backgroundTo})` : undefined;
  return {
    background: gradient ?? s?.background,
    // Đặt sau `background` để ảnh không bị phần viết tắt ghi đè.
    ...(s?.backgroundImage && {
      backgroundImage: `url("${encodeURI(s.backgroundImage)}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }),
    borderRadius: px(s?.radius),
    margin: s?.margin === undefined ? undefined : `${s.margin}px ${s.margin}px 0`,
    padding: px(s?.padding),
    border: s?.showBorder === undefined ? undefined : s.showBorder ? '1px solid var(--blk-border)' : 'none',
    boxShadow: s?.shadow !== undefined ? shadowCss(s.shadow) : s?.showShadow === undefined ? undefined : s.showShadow ? 'var(--blk-shadow)' : 'none',
  };
}

function cls(...names: (string | false | undefined)[]) {
  return names.filter(Boolean).join(' ');
}

/** Ô ảnh: ảnh của shop nếu có, không thì nền màu theo theme kèm icon. */
export function Media({ src, icon, className }: { src?: string; icon: BuiltinIcon; className?: string }) {
  return (
    <div className={cls('blk-media', !src && 'blk-media--empty', className)}>
      {src ? <img src={src} alt="" loading="lazy" /> : <Icon name={icon} size={28} className="blk-media__icon" />}
    </div>
  );
}

function SectionHeading(props: {
  title: string;
  hideTitle: boolean;
  hideSeeAll: boolean;
  seeAll: SystemPage;
  seeAllLabel?: string;
  style?: Style;
  ctx: BlockContext;
}) {
  if (props.hideTitle && props.hideSeeAll) return null;
  return (
    <div className="blk-heading">
      {!props.hideTitle && (
        <h2 className="blk-heading__title" style={{ color: props.style?.titleColor }}>
          {props.title}
        </h2>
      )}
      {!props.hideSeeAll && (
        <button
          type="button"
          className="blk-heading__more"
          style={{ color: props.style?.accentColor }}
          onClick={() => props.ctx.onNavigate({ kind: 'page', page: props.seeAll })}
        >
          {props.seeAllLabel ?? 'Xem tất cả'} <span aria-hidden="true">›</span>
        </button>
      )}
    </div>
  );
}

/** Khung chờ khi chưa có dữ liệu CMS: đúng bố cục của biến thể. Đang tải thì chưa biết có gì nên không kèm chú thích. */
function Placeholder({ layout, count, ctx }: { ctx: BlockContext; layout: 'grid-2' | 'scroll' | 'list' | 'chips' | 'grid-4' | 'grid-3' | 'feature' | 'image-cards' | 'ticket' | 'news-feature'; count: number }) {
  return (
    <div>
      <div className={`blk-skeleton blk-skeleton--${layout}`} aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="blk-skeleton__item">
            <div className="blk-skeleton__media" />
            {layout !== 'chips' && <div className="blk-skeleton__line" />}
            {(layout === 'grid-2' || layout === 'list' || layout === 'scroll') && <div className="blk-skeleton__line blk-skeleton__line--short" />}
          </div>
        ))}
      </div>
      {ctx.contentState !== 'loading' && <p className="blk-note">Chưa có nội dung.</p>}
    </div>
  );
}

/** Khách mở cửa hàng chưa có hàng nào: nói thẳng, không vẽ khung chờ như trang đang tải (S391). */
function ComingSoon({ what, ctx }: { what: 'sản phẩm' | 'dịch vụ'; ctx: BlockContext }) {
  return (
    <div className="blk-soon">
      <p>Cửa hàng đang cập nhật {what}. Bạn quay lại sau nhé.</p>
      {ctx.onAsk && (
        <button type="button" className="blk-button blk-button--sm" onClick={ctx.onAsk}>
          Nhắn cửa hàng
        </button>
      )}
    </div>
  );
}

/** Trang chủ khi tải nội dung bị lỗi: nói một lần, thay cho mọi khối cần nội dung (S445). */
export function ContentFailed({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="blk-section">
      <div className="blk-soon blk-soon--plain" role="alert">
        <p>Không tải được nội dung. Kiểm tra mạng rồi thử lại.</p>
        {onRetry && (
          <button type="button" className="blk-button blk-button--sm" onClick={onRetry}>
            Thử lại
          </button>
        )}
      </div>
    </div>
  );
}

function Section({ className, style, children, flush }: { className?: string; style?: Style; children: ReactNode; flush?: boolean }) {
  return (
    <section className={cls('blk-section', flush && 'blk-section--flush', className)} style={boxStyle(style)}>
      {children}
    </section>
  );
}

/* ───────────── Header ───────────── */

export function HeaderBlock({ variant, props, logo, onSearch }: { variant: string; props: BlockProps<'header'>; /** Logo trong Thông tin cửa hàng. */ logo?: string; onSearch?: () => void }) {
  const logoUrl = props.logoUrl ?? logo;
  // h1 (mặc định): nền trắng, tên shop màu thương hiệu. h2: nền màu thương hiệu.
  const filled = variant === 'h2' || variant === 'h4';
  return (
    <header className={cls('blk-header', `blk-header--${variant}`, filled && 'blk-header--filled')} style={boxStyle(props.style)}>
      <div className="blk-header__brand">
        {logoUrl ? (
          <img className="blk-header__logo" src={logoUrl} alt="" />
        ) : (
          <span className="blk-header__logo blk-header__logo--empty" aria-hidden="true">
            {props.title.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <div className="blk-header__text">
          <h1 className="blk-header__title" style={{ color: props.style?.titleColor }}>
            {props.title}
            {props.verified && (
              <span className="blk-header__verified" title="Đã xác thực" aria-label="Đã xác thực">
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                  <path d="M4.5 8.2 7 10.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            )}
          </h1>
          {props.subtitle && <p className="blk-header__subtitle">{props.subtitle}</p>}
        </div>
      </div>
      {props.showSearch && (
        <button type="button" className="blk-header__search" aria-label={`Tìm kiếm: ${props.searchPlaceholder}`} onClick={onSearch}>
          <Icon name="search" size={14} />
          <span>{props.searchPlaceholder}</span>
        </button>
      )}
    </header>
  );
}

/* ───────────── Banner ───────────── */

const BANNER_RATIO: Record<string, string> = { '16:9': '16 / 9', '2:3': '2 / 3', '1:1': '1 / 1', '3:1': '3 / 1', '16:9-peek': '16 / 9' };

export function BannerBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'banner'>; ctx: BlockContext }) {
  const slides = ctx.data?.banners ?? [];
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!props.autoplay || slides.length < 2) return;
    const t = setInterval(() => setActive((i) => (i + 1) % slides.length), props.intervalMs);
    return () => clearInterval(t);
  }, [props.autoplay, props.intervalMs, slides.length]);

  const ratio = BANNER_RATIO[variant] ?? '16 / 9';
  return (
    <section className={cls('blk-banner', variant === '16:9-peek' && 'blk-banner--peek')} style={boxStyle(props.style)}>
      {slides.length === 0 && ctx.contentState === 'loading' ? (
        <div className="blk-banner__frame blk-skeleton" style={{ aspectRatio: ratio }} aria-hidden="true">
          <div className="blk-skeleton__fill" />
        </div>
      ) : slides.length === 0 ? (
        <>
          <div className="blk-banner__frame" style={{ aspectRatio: ratio }}>
            <div className="blk-banner__slide blk-banner__slide--empty">Banner</div>
          </div>
          <p className="blk-note">Chưa có banner.</p>
        </>
      ) : (
        <div className="blk-banner__frame" style={{ aspectRatio: ratio }}>
          <div className="blk-banner__track" style={{ transform: `translateX(-${active * 100}%)` }}>
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className="blk-banner__slide"
                aria-hidden={i !== active}
                tabIndex={i === active ? 0 : -1}
                onClick={() => s.link && ctx.onNavigate(s.link)}
              >
                {s.imageUrl ? (
                  <img src={s.imageUrl} alt={s.title} fetchPriority={i === 0 ? 'high' : 'low'} />
                ) : (
                  <span className="blk-banner__text">
                    <strong>{s.title}</strong>
                    {s.subtitle && <span>{s.subtitle}</span>}
                  </span>
                )}
              </button>
            ))}
          </div>
          {slides.length > 1 && (
            <div className="blk-banner__dots" aria-hidden="true">
              {slides.map((s, i) => (
                <span key={s.id} className={i === active ? 'blk-banner__dot blk-banner__dot--active' : 'blk-banner__dot'} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ───────────── Thao tác nhanh ───────────── */

export function QuickActionsBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'quick_actions'>; ctx: BlockContext }) {
  const items = props.items.filter((i) => !i.hidden);
  const horizontal = variant === 'card-horizontal';
  const columns = { gridTemplateColumns: `repeat(${props.columns}, 1fr)` };
  const buttons = items.map((item, i) => (
    <button key={i} type="button" className="blk-actions__item" onClick={() => ctx.onNavigate(item.link)}>
      <span className="blk-actions__icon" style={{ color: props.style?.accentColor }}>
        {item.iconUrl ? (
          <img src={item.iconUrl} alt="" />
        ) : item.icon ? (
          <Icon name={item.icon} size={22} />
        ) : (
          <span className="blk-actions__initial">{item.label.trim().charAt(0).toUpperCase()}</span>
        )}
      </span>
      <span className="blk-actions__label">{item.label}</span>
    </button>
  ));
  return (
    <Section className={cls('blk-card', 'blk-actions', `blk-actions--${variant}`)} style={props.style}>
      {variant === 'feature' ? (
        <>
          <div className="blk-actions__grid blk-actions__grid--feature">{buttons.slice(0, 3)}</div>
          {buttons.length > 3 && <div className="blk-actions__grid blk-actions__grid--rest" style={columns}>{buttons.slice(3)}</div>}
        </>
      ) : (
        <div className="blk-actions__grid" style={horizontal || variant === 'scroll' ? undefined : columns}>{buttons}</div>
      )}
    </Section>
  );
}

/* ───────────── Danh mục ───────────── */

export function CategoryGridBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'category_grid'>; ctx: BlockContext }) {
  const items = ctx.data?.categories?.filter((c) => !c.parentId).slice(0, props.limit);
  const layout = variant === 'chips' || variant === 'image-cards' ? variant : 'grid-4';
  return (
    <Section style={props.style}>
      <SectionHeading {...props} seeAll="products" ctx={ctx} />
      {!items?.length ? (
        <Placeholder ctx={ctx} layout={layout} count={Math.min(props.limit, variant === 'grid' ? 8 : variant === 'scroll' ? 4 : 5)} />
      ) : (
        <div className={`blk-cats blk-cats--${variant}`}>
          {items.map((c) => (
            <button key={c.id} type="button" className="blk-cats__item" onClick={() => ctx.onNavigate({ kind: 'category', id: c.id })}>
              {variant !== 'chips' && <Media src={c.imageUrl} icon="grid" className="blk-cats__media" />}
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ───────────── Sản phẩm ───────────── */

export function ProductGridBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'product_grid'>; ctx: BlockContext }) {
  const items = pickProducts(ctx.data, props.source);
  const soon = !!ctx.data?.products && !items.length && !ctx.preview;
  const layout = variant === 'grid-2' || variant === 'grid-3' || variant === 'feature' || variant === 'list' ? variant : 'scroll';
  return (
    <Section style={props.style} flush>
      {!soon && <SectionHeading {...props} seeAll="products" ctx={ctx} />}
      {soon ? (
        <ComingSoon what="sản phẩm" ctx={ctx} />
      ) : !items.length ? (
        <Placeholder ctx={ctx} layout={layout} count={Math.min(props.source.limit, 4)} />
      ) : (
        <div className={`blk-cards blk-cards--${layout}`}>
          {items.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              onOpen={(id) => ctx.onNavigate({ kind: 'product', id })}
              onAdd={layout === 'grid-3' ? undefined : ctx.onAddToCart}
              compact={layout === 'grid-3'}
              extra={props.showSold && p.soldCount !== undefined && <span className="blk-item__meta">Đã bán {formatCount(p.soldCount)}</span>}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

/** Thẻ sản phẩm dùng chung. Có `onAdd` thì hiện nút "+" thêm nhanh vào giỏ. */
export function ProductCard({
  product,
  onOpen,
  onAdd,
  extra,
  compact = false,
}: {
  product: ProductData;
  onOpen: (id: string) => void;
  onAdd?: (id: string) => void;
  extra?: ReactNode;
  compact?: boolean;
}) {
  const left = stockLeft(product);
  const soldOut = left === 0;
  const canAdd = onAdd && !soldOut;
  return (
    <div className={cls('blk-product', canAdd && 'blk-product--add', soldOut && 'blk-product--sold-out')}>
      <button type="button" className="blk-item" onClick={() => onOpen(product.id)}>
        <div className="blk-item__media-wrap">
          <Media src={product.imageUrl} icon="bag" className="blk-item__media" />
          {!compact && !soldOut && <Discount price={product.price} original={product.originalPrice} />}
          {soldOut && <span className="blk-item__sold-out">{STOCK_COPY.soldOut}</span>}
        </div>
        <div className="blk-item__body">
          <p className="blk-item__name">{product.name}</p>
          {!compact && product.unit && <span className="blk-item__meta">{product.unit}</span>}
          <Price price={product.price} original={compact ? undefined : product.originalPrice} from={!!product.variants?.length} />
          {isLow(left) && <span className="blk-item__left">{STOCK_COPY.left(left)}</span>}
          {!compact && extra}
        </div>
      </button>
      {canAdd && (
        <button type="button" className="blk-product__add" aria-label={product.variants?.length ? `Chọn lựa chọn của ${product.name}` : `Thêm ${product.name} vào giỏ`} onClick={() => onAdd(product.id)}>
          +
        </button>
      )}
    </div>
  );
}

export const STOCK_COPY = { soldOut: 'Hết hàng', left: (n: number) => `Chỉ còn ${n}` };
/** Còn ít tới mức đáng báo cho khách. */
export const isLow = (left: number | undefined): left is number => left !== undefined && left > 0 && left <= LOW_STOCK;

export function Discount({ price, original }: { price?: number; original?: number }) {
  if (price === undefined || !original || original <= price) return null;
  return <span className="blk-item__badge">-{Math.round((1 - price / original) * 100)}%</span>;
}

export function Price({ price, original, from }: { price?: number; original?: number; from?: boolean }) {
  if (price === undefined) {
    return (
      <div className="blk-item__prices">
        <span className="blk-item__price">{CONTACT_PRICE}</span>
      </div>
    );
  }
  return (
    <div className="blk-item__prices">
      <span className="blk-item__price">
        {from && <small className="blk-item__from">Từ </small>}
        {formatVnd(price)}
      </span>
      {original !== undefined && original > price && <s className="blk-item__old">{formatVnd(original)}</s>}
    </div>
  );
}

/* ───────────── Dịch vụ ───────────── */

export function ServiceGridBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'service_grid'>; ctx: BlockContext }) {
  const items = ctx.data?.services?.slice(0, props.source.limit);
  const soon = items?.length === 0 && !ctx.preview;
  const layout = variant === 'grid-2' ? 'grid-2' : variant === 'list' ? 'list' : 'scroll';
  return (
    <Section style={props.style} flush>
      {!soon && <SectionHeading {...props} seeAll="services" ctx={ctx} />}
      {soon ? (
        <ComingSoon what="dịch vụ" ctx={ctx} />
      ) : !items?.length ? (
        <Placeholder ctx={ctx} layout={layout} count={Math.min(props.source.limit, 4)} />
      ) : (
        <div className={`blk-cards blk-cards--${layout}`}>
          {items.map((s) => {
            const open = () => ctx.onNavigate({ kind: 'service', id: s.id });
            return (
              <div key={s.id} className="blk-item">
                <button type="button" className="blk-item__media-wrap" onClick={open} aria-label={s.name}>
                  <Media src={s.imageUrl} icon="sparkle" className="blk-item__media" />
                  <Discount price={s.price} original={s.originalPrice} />
                </button>
                <div className="blk-item__body">
                  <p className="blk-item__name">{s.name}</p>
                  {(s.sessions !== undefined || s.durationMin !== undefined) && (
                    <div className="blk-item__meta">
                      {s.sessions !== undefined && (
                        <span>
                          <Icon name="calendar" size={11} /> {s.sessions} buổi
                        </span>
                      )}
                      {s.sessions !== undefined && s.durationMin !== undefined && <span aria-hidden="true">·</span>}
                      {s.durationMin !== undefined && (
                        <span>
                          <Icon name="clock" size={11} /> {s.durationMin} phút
                        </span>
                      )}
                    </div>
                  )}
                  {props.showRating && s.rating !== undefined && (
                    <div className="blk-item__meta">
                      <span className="blk-item__star">★</span> {s.rating.toFixed(1)}
                      {s.usedCount !== undefined && (
                        <>
                          <span aria-hidden="true">·</span> {formatCount(s.usedCount)} đã dùng
                        </>
                      )}
                    </div>
                  )}
                  <Price price={s.price} original={s.originalPrice} />
                  <button type="button" className="blk-button blk-button--block" onClick={ctx.onBook ? () => ctx.onBook!(s.id) : open}>
                    Đặt ngay
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

/* ───────────── Ưu đãi ───────────── */

export function PromotionBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'promotion'>; ctx: BlockContext }) {
  const items = ctx.data?.promotions?.slice(0, props.limit);
  return (
    <Section style={props.style} flush className="blk-promos">
      <SectionHeading {...props} seeAll="promotions" ctx={ctx} />
      {!items?.length ? (
        <Placeholder ctx={ctx} layout={variant === 'ticket' ? 'ticket' : variant === 'vouchers' ? 'list' : 'scroll'} count={Math.min(props.limit, 3)} />
      ) : (
        <PromoTrack variant={variant} items={items} onNavigate={ctx.onNavigate} />
      )}
    </Section>
  );
}

/** Hàng ưu đãi vuốt ngang; từ hai thẻ có chấm trang để khách biết còn thẻ phía sau. Kiểu vé xếp dọc nên không cần. */
function PromoTrack({ variant, items, onNavigate }: { variant: string; items: NonNullable<BlockData['promotions']>; onNavigate: (link: Link) => void }) {
  const [active, setActive] = useState(0);
  const onScroll = (el: HTMLDivElement) => {
    const [first, second] = el.children as unknown as HTMLElement[];
    if (!second) return;
    // Thẻ cuối không kéo được tới mép trái, nên cuộn hết hàng thì tính là thẻ cuối.
    const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    setActive(atEnd ? items.length - 1 : Math.round(el.scrollLeft / (second.offsetLeft - first!.offsetLeft)));
  };
  return (
    <>
      <div className={`blk-promos__track blk-promos__track--${variant}`} onScroll={(e) => onScroll(e.currentTarget)}>
        {items.map((p) => (
          <PromoCard key={p.id} promo={p} withImage={variant === 'cards'} ticket={variant === 'ticket'} onNavigate={onNavigate} />
        ))}
      </div>
      {variant !== 'ticket' && items.length > 1 && (
        <div className="blk-promos__dots" aria-hidden="true">
          {items.map((p, i) => (
            <span key={p.id} className={cls('blk-promos__dot', i === active && 'blk-promos__dot--active')} />
          ))}
        </div>
      )}
    </>
  );
}

export function PromoCard({ promo: p, withImage, onNavigate, ticket = false }: { promo: NonNullable<BlockData['promotions']>[number]; withImage: boolean; onNavigate: (link: Link) => void; ticket?: boolean }) {
  // Nhãn và mức giảm đọc liền nhau ("Giảm đến" + "30%"), nên thẻ có ảnh gắn cả hai lên ảnh.
  const isText = p.highlight.length > 6;
  const offer = (
    <>
      {p.label && <p className="blk-promo__label">{p.label}</p>}
      <p className={cls('blk-promo__highlight', isText && 'blk-promo__highlight--text')}>{p.highlight}</p>
    </>
  );
  return (
    <div className={cls('blk-promo', ticket && 'blk-promo--ticket', withImage && 'blk-promo--media')}>
      {ticket && <div className="blk-promo__stub">{p.highlight}</div>}
      {withImage && <Media src={p.imageUrl} icon="gift" className="blk-promo__media" />}
      {withImage && <div className={cls('blk-promo__tag', isText && 'blk-promo__tag--text')}>{offer}</div>}
      <div className="blk-promo__body">
        <p className="blk-promo__title">{p.title}</p>
        {ticket && p.label && <p className="blk-promo__label">{p.label}</p>}
        {!ticket && !withImage && offer}
        {p.note && <p className="blk-promo__note">{p.note}</p>}
        <button type="button" className="blk-button blk-button--sm" onClick={() => onNavigate(p.link)}>
          {p.ctaLabel} <span aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  );
}

/* ───────────── CTA Zalo OA ───────────── */

export function CtaOaBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'cta_oa'>; ctx: BlockContext }) {
  const action = variant === 'card' ? props.action : variant;
  const link: Link = action === 'chat' ? { kind: 'chat_oa' } : { kind: 'follow_oa' };
  const button = (
    <button
      type="button"
      className={cls('blk-button', variant === 'card' && 'blk-button--block')}
      style={{ background: props.style?.accentColor }}
      onClick={() => ctx.onNavigate(link)}
    >
      {props.buttonLabel}
    </button>
  );

  const logoUrl = props.logoUrl ?? ctx.data?.profile?.logoUrl;
  if (variant === 'card') {
    return (
      <Section className="blk-card blk-oa" style={props.style}>
        <div className="blk-oa__head">
          {logoUrl ? (
            <img className="blk-oa__logo" src={logoUrl} alt="" />
          ) : (
            <span className="blk-oa__logo blk-oa__logo--empty" aria-hidden="true">
              {props.title.trim().charAt(0).toUpperCase()}
            </span>
          )}
          <div>
            <p className="blk-oa__name" style={{ color: props.style?.titleColor }}>
              {props.title}
            </p>
            <p className="blk-oa__sub">{props.subtitle}</p>
          </div>
        </div>
        {props.description && <p className="blk-oa__desc">{props.description}</p>}
        {button}
      </Section>
    );
  }
  return (
    <Section className="blk-card blk-cta" style={props.style}>
      <div className="blk-cta__text">
        <div className="blk-cta__title" style={{ color: props.style?.titleColor }}>
          {props.title}
        </div>
        {props.description && <div className="blk-cta__desc">{props.description}</div>}
      </div>
      {button}
    </Section>
  );
}

/* ───────────── Thẻ thành viên ───────────── */

export function MembershipBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'membership'>; ctx: BlockContext }) {
  const m = ctx.data?.membership;
  if (m === undefined) return null;
  if (variant === 'compact') {
    return (
      <Section className="blk-card blk-member blk-member--compact" style={props.style}>
        <button type="button" className="blk-member__compact-link" onClick={() => ctx.onNavigate({ kind: 'page', page: 'account' })}>
          <Icon name="crown" size={20} />
          {m ? <><span>{m.tierName}</span><strong>{m.points.toLocaleString('vi-VN')} điểm</strong></> : <span>Đăng nhập để tích điểm</span>}
          <span aria-hidden="true">›</span>
        </button>
      </Section>
    );
  }
  const progress = m?.nextTierPoints ? Math.min(100, Math.round((m.points / m.nextTierPoints) * 100)) : 100;
  return (
    <Section className="blk-card blk-member" style={props.style}>
      <div className="blk-member__main">
        <div className="blk-member__head">
          <div>
            <p className="blk-member__title" style={{ color: props.style?.titleColor }}>
              {props.title}
            </p>
            <p className="blk-member__sub">{props.subtitle}</p>
          </div>
          {m && (
            <span className="blk-member__tier">
              <Icon name="crown" size={16} /> {m.tierName}
            </span>
          )}
        </div>
        {m ? (
          <>
            <p className="blk-member__points">
              {m.points.toLocaleString('vi-VN')} <span>điểm</span>
            </p>
            {m.nextTierName && m.nextTierPoints && (
              <>
                <div className="blk-member__next">
                  <span>Đến hạng {m.nextTierName}</span>
                  <strong>
                    {m.points.toLocaleString('vi-VN')} / {m.nextTierPoints.toLocaleString('vi-VN')}
                  </strong>
                </div>
                <div
                  className="blk-member__bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  aria-label={`Tiến độ lên hạng ${m.nextTierName}`}
                >
                  <span style={{ width: `${progress}%` }} />
                </div>
              </>
            )}
          </>
        ) : (
          <p className="blk-member__guest">Đăng nhập để tích điểm và nhận ưu đãi thành viên.</p>
        )}
      </div>
      <div className="blk-member__foot">
        <button type="button" className="blk-member__link" onClick={() => ctx.onNavigate({ kind: 'page', page: 'account' })}>
          {m ? 'Xem thẻ' : 'Đăng nhập'} <span aria-hidden="true">›</span>
        </button>
        <button type="button" className="blk-member__link blk-member__link--muted" onClick={() => ctx.onNavigate({ kind: 'page', page: 'promotions' })}>
          <Icon name="gift" size={14} /> Ưu đãi <span aria-hidden="true">›</span>
        </button>
      </div>
    </Section>
  );
}

/* ───────────── Tin tức ───────────── */

export function NewsItem({ item: n, onOpen }: { item: NonNullable<BlockData['news']>[number]; onOpen: (postId: string) => void }) {
  return (
    <button type="button" className="blk-news__item" onClick={() => onOpen(n.id)}>
      <Media src={n.imageUrl} icon="news" className="blk-news__media" />
      <div className="blk-news__body">
        {n.tag && <span className="blk-chip">{n.tag}</span>}
        <p className="blk-news__title">{n.title}</p>
        <span className="blk-news__date">{n.date}</span>
      </div>
    </button>
  );
}

export function NewsBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'news'>; ctx: BlockContext }) {
  const items = ctx.data?.news?.slice(0, props.limit);
  return (
    <Section style={props.style} flush>
      <SectionHeading {...props} seeAll="news" seeAllLabel="Xem thêm" ctx={ctx} />
      {!items?.length ? (
        <Placeholder ctx={ctx} layout={variant === 'feature' ? 'news-feature' : variant === 'cards' ? 'scroll' : 'list'} count={Math.min(props.limit, 3)} />
      ) : (
        <div className={`blk-news blk-news--${variant}`}>
          {items.map((n) => (
            <NewsItem key={n.id} item={n} onOpen={(id) => ctx.onNavigate({ kind: 'post', id })} />
          ))}
        </div>
      )}
    </Section>
  );
}

/* ───────────── Lợi ích & cam kết ───────────── */

const BENEFIT_ICONS: BuiltinIcon[] = ['shield', 'award', 'headset', 'heart', 'star', 'clock'];

export function CtaBlock({ variant, props, ctx }: { variant: string; props: BlockProps<'cta'>; ctx: BlockContext }) {
  return (
    <Section className={cls('blk-card', 'blk-callout', `blk-callout--${variant}`)} style={props.style}>
      {props.imageUrl && <img className="blk-callout__image" src={props.imageUrl} alt="" loading="lazy" />}
      <div className="blk-callout__text">
        <h2 className="blk-heading__title" style={{ color: props.style?.titleColor }}>
          {props.title}
        </h2>
        {props.subtitle && <p>{props.subtitle}</p>}
      </div>
      <button type="button" className="blk-button" style={{ background: props.style?.accentColor }} onClick={() => ctx.onNavigate(props.link)}>
        {props.buttonLabel}
      </button>
    </Section>
  );
}

/** Vị trí trượt kế tiếp của một hàng ngang: tiến một ô, tới cuối thì quay về đầu. */
export function nextSlideLeft(left: number, viewport: number, content: number, step: number): number {
  const max = content - viewport;
  if (max <= 1) return 0;
  return left >= max - 1 ? 0 : Math.min(left + step, max);
}

/** Tự trượt một hàng ngang. Dừng khi khách chạm, rê chuột hoặc đang chọn bằng bàn phím; tắt khi máy giảm chuyển động. */
function useAutoSlide(ref: RefObject<HTMLElement | null>, enabled: boolean, intervalMs = 2500) {
  useEffect(() => {
    const row = ref.current;
    if (!enabled || !row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let held = false;
    const hold = () => { held = true; };
    const release = () => { held = false; };
    const stops = ['pointerenter', 'pointerdown', 'focusin'] as const;
    const goes = ['pointerleave', 'pointercancel', 'focusout'] as const;
    stops.forEach((e) => row.addEventListener(e, hold));
    goes.forEach((e) => row.addEventListener(e, release));
    const timer = setInterval(() => {
      const [first, second] = row.children as unknown as HTMLElement[];
      if (held || !first || !second) return;
      row.scrollTo({ left: nextSlideLeft(row.scrollLeft, row.clientWidth, row.scrollWidth, second.offsetLeft - first.offsetLeft), behavior: 'smooth' });
    }, intervalMs);
    return () => {
      clearInterval(timer);
      stops.forEach((e) => row.removeEventListener(e, hold));
      goes.forEach((e) => row.removeEventListener(e, release));
    };
  }, [ref, enabled, intervalMs]);
}

export function PartnersBlock({ variant, props }: { variant: string; props: BlockProps<'partners'> }) {
  const list = useRef<HTMLUListElement>(null);
  useAutoSlide(list, variant === 'row');
  return (
    <Section className={cls('blk-card', 'blk-partners', `blk-partners--${variant}`)} style={props.style}>
      {!props.hideTitle && !!props.title && (
        <h2 className="blk-heading__title" style={{ color: props.style?.titleColor }}>
          {props.title}
        </h2>
      )}
      <ul ref={list} className="blk-partners__list">
        {props.items.map((item, i) => (
          <li key={i} className="blk-partners__item">
            {item.imageUrl ? <img src={item.imageUrl} alt={item.name} loading="lazy" /> : <span>{item.name}</span>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function BenefitsBlock({ variant, props }: { variant: string; props: BlockProps<'benefits'> }) {
  return (
    <Section className={cls('blk-card', 'blk-benefits', `blk-benefits--${variant}`)} style={props.style}>
      {props.items.map((item, i) => (
        <div key={i} className="blk-benefits__item">
          <span className="blk-benefits__icon" style={{ color: props.style?.accentColor }}>
            {item.iconUrl ? <img src={item.iconUrl} alt="" /> : <Icon name={item.icon ?? BENEFIT_ICONS[i % BENEFIT_ICONS.length]!} size={20} />}
          </span>
          <div>
            <p className="blk-benefits__title" style={{ color: props.style?.titleColor }}>
              {item.title}
            </p>
            {item.description && <p className="blk-benefits__desc">{item.description}</p>}
          </div>
        </div>
      ))}
    </Section>
  );
}
