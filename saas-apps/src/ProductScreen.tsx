import { CATALOG_COPY, ProductDetail, productsIn, stockLeft, withoutPrice, type BlockData } from '@saas/blocks';
import { useEffect, useState } from 'react';
import { loadProduct, type ProductResult } from './product';

interface Props {
  apiUrl: string;
  merchantId: string;
  productId: string;
  preview: string | null;
  onPreviewExpired: () => void;
  data?: BlockData;
  onOpen: (id: string) => void;
  onBrowse: () => void;
  onAdd: (productId: string, name?: string, variant?: { id: string; name: string }, left?: number) => void;
  onAsk: () => void;
  /** Shop chỉ nhận liên hệ và có số điện thoại (S508). */
  onCall?: () => void;
  /** Xem mẫu: lấy chi tiết từ mẫu thay vì gọi máy chủ. */
  local?: (id: string) => ProductResult;
}

export function ProductScreen({ apiUrl, merchantId, productId, preview, onPreviewExpired, data, onOpen, onBrowse, onAdd, onAsk, onCall, local }: Props) {
  const [result, setResult] = useState<ProductResult>();
  const [attempt, setAttempt] = useState(0);
  const [variantId, setVariantId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    setVariantId(null);
    if (local) {
      setResult(local(productId));
      return;
    }
    void loadProduct(apiUrl, merchantId, productId, fetch, preview).then((r) => {
      if (cancelled) return;
      if (!r.ok && r.reason === 'preview_expired') onPreviewExpired();
      else setResult(r);
    });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId, productId, preview, onPreviewExpired, attempt, local]);

  if (!result) {
    return (
      <div className="rt-center" role="status">
        <div className="rt-spinner" aria-hidden="true" />
        Đang tải sản phẩm…
      </div>
    );
  }
  if (!result.ok) {
    const gone = result.reason === 'gone';
    return (
      <div className="rt-center" role="alert">
        <h2 className="rt-error__title">{gone ? 'Sản phẩm không còn bán' : 'Không tải được sản phẩm'}</h2>
        <p className="rt-error__body">{gone ? 'Mời bạn xem các sản phẩm khác của cửa hàng.' : 'Kiểm tra kết nối mạng rồi thử lại.'}</p>
        <button type="button" className="blk-button" onClick={gone ? onBrowse : () => setAttempt((n) => n + 1)}>
          {gone ? CATALOG_COPY.seeAll : 'Thử lại'}
        </button>
      </div>
    );
  }

  const contactOnly = !!data?.contactOnly;
  const p = result.product;
  const chosen = p.variants.find((v) => v.id === variantId);
  const needsVariant = p.variants.length > 0 && !chosen;
  const left = stockLeft(p, chosen?.id);
  const categories = data?.categories ?? [];
  const related = p.categoryId ? productsIn(data?.products ?? [], categories, p.categoryId).filter((x) => x.id !== p.id).slice(0, 4) : [];
  return (
    <>
      <div className="rt-scroll">
        <ProductDetail key={p.id} product={contactOnly ? withoutPrice(p) : p} categoryName={categories.find((c) => c.id === p.categoryId)?.name} related={related} onOpen={onOpen} onAdd={contactOnly ? undefined : (id) => onAdd(id)} variantId={variantId} onVariant={setVariantId} />
      </div>
      {contactOnly ? (
        <div className={onCall ? 'rt-buybar rt-buybar--split' : 'rt-buybar'}>
          {onCall && (
            <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={onCall}>
              {CATALOG_COPY.call}
            </button>
          )}
          <button type="button" className="blk-button blk-button--block" onClick={onAsk}>
            {CATALOG_COPY.consult}
          </button>
        </div>
      ) : (
        <div className="rt-buybar rt-buybar--split">
          <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={onAsk}>
            {CATALOG_COPY.ask}
          </button>
          <button type="button" className="blk-button blk-button--block" disabled={needsVariant || left === 0} onClick={() => onAdd(p.id, p.name, chosen && { id: chosen.id, name: chosen.name }, left)}>
            {left === 0 ? CATALOG_COPY.soldOut : needsVariant ? CATALOG_COPY.pickVariant : CATALOG_COPY.addToCart}
          </button>
        </div>
      )}
    </>
  );
}
