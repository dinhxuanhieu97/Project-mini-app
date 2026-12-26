/** Trang Sản phẩm và trang chi tiết. Thuần hiển thị: dữ liệu và điều hướng do runtime truyền vào. */
import { useState, type ReactNode } from 'react';
import { Media, ProductCard, STOCK_COPY, isLow } from './blocks';
import type { BlockData, CategoryData, ProductData, ProductDetailData } from './data';
import { CONTACT_PRICE, categoryTree, formatVnd, productsIn, stockLeft } from './data';

export const CATALOG_COPY = {
  all: 'Tất cả',
  empty: 'Chưa có sản phẩm. Bạn quay lại sau nhé.',
  emptyCategory: 'Danh mục này chưa có sản phẩm.',
  seeAll: 'Xem tất cả sản phẩm',
  description: 'Mô tả sản phẩm',
  noDescription: 'Cửa hàng chưa viết mô tả. Chat với cửa hàng để hỏi thêm.',
  related: 'Sản phẩm liên quan',
  addToCart: 'Thêm vào giỏ',
  pickVariant: 'Chọn lựa chọn',
  variants: 'Lựa chọn',
  from: 'Từ',
  ask: 'Chat hỏi shop',
  consult: 'Nhắn tư vấn',
  call: 'Gọi điện',
  soldOut: STOCK_COPY.soldOut,
} as const;

function Chip({ active, onClick, children, className, disabled }: { active: boolean; onClick: () => void; children: ReactNode; className: string; disabled?: boolean }) {
  return (
    <button type="button" className={active ? `${className} ${className}--active` : className} aria-pressed={active} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

/**
 * Bố cục: hàng danh mục gốc ở trên, cột danh mục con bên trái, lưới 2 cột bên phải.
 * `categoryId` có thể là danh mục gốc, danh mục con, hoặc null (tất cả).
 */
export function CatalogPage({
  data,
  categoryId,
  onCategory,
  onOpen,
  onAdd,
}: {
  data: BlockData;
  categoryId: string | null;
  onCategory: (id: string | null) => void;
  onOpen: (productId: string) => void;
  onAdd?: (productId: string) => void;
}) {
  const categories = data.categories ?? [];
  const products = data.products ?? [];
  const { roots, root, children, current } = categoryTree(categories, categoryId);
  const shown = current ? productsIn(products, categories, current.id) : products;

  return (
    <div className="blk-catalog">
      {roots.length > 0 && (
        <div className="blk-catalog__roots">
          <Chip className="blk-catalog__root" active={!current} onClick={() => onCategory(null)}>
            {CATALOG_COPY.all}
          </Chip>
          {roots.map((c) => (
            <Chip key={c.id} className="blk-catalog__root" active={root?.id === c.id} onClick={() => onCategory(c.id)}>
              {c.imageUrl && <img src={c.imageUrl} alt="" />}
              <span>{c.name}</span>
            </Chip>
          ))}
        </div>
      )}
      <div className="blk-catalog__body">
        {root && children.length > 0 && (
          <div className="blk-catalog__rail">
            {[{ ...root, name: CATALOG_COPY.all as string }, ...children].map((c, i) => (
              <Chip key={c.id} className="blk-catalog__sub" active={current?.id === c.id} onClick={() => onCategory(c.id)}>
                <Media src={i === 0 ? root.imageUrl : c.imageUrl} icon="grid" className="blk-catalog__sub-media" />
                <span>{c.name}</span>
              </Chip>
            ))}
          </div>
        )}
        <div className="blk-catalog__grid-wrap">
          {shown.length === 0 ? (
            <div className="blk-catalog__empty">
              <p>{products.length === 0 ? CATALOG_COPY.empty : CATALOG_COPY.emptyCategory}</p>
              {products.length > 0 && (
                <button type="button" className="blk-button blk-button--sm" onClick={() => onCategory(null)}>
                  {CATALOG_COPY.seeAll}
                </button>
              )}
            </div>
          ) : (
            <div className="blk-catalog__grid">
              {shown.map((p) => (
                <ProductCard key={p.id} product={p} onOpen={onOpen} onAdd={onAdd} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProductDetail({
  product,
  categoryName,
  related,
  onOpen,
  onAdd,
  variantId,
  onVariant,
}: {
  product: ProductDetailData;
  categoryName?: string;
  related: ProductData[];
  onOpen: (productId: string) => void;
  onAdd?: (productId: string) => void;
  /** Biến thể đang chọn; trống thì hiện giá thấp nhất. */
  variantId?: string | null;
  onVariant?: (variantId: string) => void;
}) {
  const [slide, setSlide] = useState(0);
  const images = product.images;
  const variants = product.variants ?? [];
  const chosen = variants.find((v) => v.id === variantId);
  const price = chosen?.price ?? product.price;
  const left = stockLeft(product, chosen?.id);
  return (
    <div className="blk-detail">
      <div className="blk-detail__gallery">
        <div
          className="blk-detail__track"
          onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
        >
          {(images.length ? images : [undefined]).map((src, i) => (
            <Media key={src ?? i} src={src} icon="bag" className="blk-detail__image" />
          ))}
        </div>
        {images.length > 1 && (
          <div className="blk-detail__dots" aria-hidden="true">
            {images.map((_, i) => (
              <span key={i} className={i === slide ? 'blk-detail__dot blk-detail__dot--active' : 'blk-detail__dot'} />
            ))}
          </div>
        )}
      </div>
      <div className="blk-detail__block">
        <div className="blk-detail__prices">
          <span className="blk-detail__price">
            {price !== undefined && variants.length > 0 && !chosen && <small className="blk-item__from">{CATALOG_COPY.from} </small>}
            {price === undefined ? CONTACT_PRICE : formatVnd(price)}
          </span>
          {price !== undefined && product.originalPrice !== undefined && product.originalPrice > price && (
            <>
              <s className="blk-item__old">{formatVnd(product.originalPrice)}</s>
              <span className="blk-detail__badge">-{Math.round((1 - price / product.originalPrice) * 100)}%</span>
            </>
          )}
          {left === 0 && <span className="blk-detail__badge blk-detail__badge--sold-out">{CATALOG_COPY.soldOut}</span>}
          {isLow(left) && <span className="blk-item__left">{STOCK_COPY.left(left)}</span>}
        </div>
        <h2 className="blk-detail__name">{product.name}</h2>
        {(product.unit || categoryName) && <p className="blk-detail__meta">{[categoryName, product.unit].filter(Boolean).join(' · ')}</p>}
      </div>
      {variants.length > 0 && (
        <div className="blk-detail__block" role="group" aria-label={CATALOG_COPY.variants}>
          <h3 className="blk-detail__heading">{CATALOG_COPY.variants}</h3>
          <div className="blk-variants">
            {variants.map((v) => (
              <Chip key={v.id} className="blk-variant" active={v.id === variantId} disabled={v.stock === 0} onClick={() => onVariant?.(v.id)}>
                <span className="blk-variant__name">{v.name}</span>
                {v.price !== undefined && <span className="blk-variant__price">{formatVnd(v.price)}</span>}
                {v.stock === 0 && <span className="blk-variant__sold-out">{CATALOG_COPY.soldOut}</span>}
                {isLow(v.stock) && <span className="blk-variant__left">{STOCK_COPY.left(v.stock)}</span>}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className="blk-detail__block">
        <h3 className="blk-detail__heading">{CATALOG_COPY.description}</h3>
        <p className={product.description ? 'blk-detail__text' : 'blk-note'}>{product.description || CATALOG_COPY.noDescription}</p>
      </div>
      {related.length > 0 && (
        <div className="blk-detail__block">
          <h3 className="blk-detail__heading">{CATALOG_COPY.related}</h3>
          <div className="blk-cards blk-cards--grid-2">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} onOpen={onOpen} onAdd={onAdd} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
