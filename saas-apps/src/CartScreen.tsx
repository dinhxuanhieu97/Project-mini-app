import { Media, formatVnd, isLow, type ProductData } from '@saas/blocks';
import { MAX_QUANTITY } from '@saas/schema';
import { lineKey, priceCart, type Cart } from './cart';
import { CART_COPY, VOUCHER_COPY } from './shop-copy';

interface Props {
  cart: Cart;
  products: ProductData[];
  onQuantity: (key: string, quantity: number) => void;
  onOpen: (productId: string) => void;
  onBrowse: () => void;
  onOrders: () => void;
  onCheckout: () => void;
  /** Mã khách vừa chọn ở trang Ưu đãi; tính tiền ở màn Đặt hàng. */
  voucher?: string;
  onDropVoucher: () => void;
}

export function CartScreen({ cart, products, onQuantity, onOpen, onBrowse, onOrders, onCheckout, voucher, onDropVoucher }: Props) {
  const { rows, total, orderable } = priceCart(cart, products);
  const note = voucher && (
    <p className="rt-vc-note" role="status">
      {VOUCHER_COPY.kept(voucher)}
      <button type="button" className="rt-link" onClick={onDropVoucher}>
        {VOUCHER_COPY.drop}
      </button>
    </p>
  );
  if (!rows.length) {
    return (
      <div className="rt-center">
        <p className="rt-error__body">{CART_COPY.empty}</p>
        {note}
        <button type="button" className="blk-button" onClick={onBrowse}>
          {CART_COPY.browse}
        </button>
        <button type="button" className="rt-link" onClick={onOrders}>
          {CART_COPY.myOrders}
        </button>
      </div>
    );
  }
  return (
    <>
      <div className="rt-scroll">
        <ul className="rt-list">
          {rows.map(({ line, product, price, left, short }) => (
            <li key={lineKey(line)} className="rt-line">
              <Media src={product?.imageUrl} icon="bag" className="rt-line__media" />
              <div className="rt-line__body">
                {product ? (
                  <button type="button" className="rt-line__name" onClick={() => onOpen(product.id)}>
                    {product.name}
                  </button>
                ) : (
                  <strong className="rt-line__name">{line.name}</strong>
                )}
                {line.variant && <span className="rt-line__variant">{line.variant}</span>}
                {product && left === 0 ? (
                  <span className="rt-warn">{CART_COPY.soldOut}</span>
                ) : product ? (
                  <>
                    <span className="rt-line__price">{formatVnd(price!)}</span>
                    <div className="rt-stepper">
                      <button type="button" aria-label={`Bớt 1 ${product.name}`} onClick={() => onQuantity(lineKey(line), line.quantity - 1)}>
                        −
                      </button>
                      <output aria-label="Số lượng">{line.quantity}</output>
                      <button
                        type="button"
                        aria-label={`Thêm 1 ${product.name}`}
                        disabled={line.quantity >= Math.min(MAX_QUANTITY, left ?? MAX_QUANTITY)}
                        onClick={() => onQuantity(lineKey(line), line.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                    {short ? (
                      <div className="rt-short" role="alert">
                        <span className="rt-warn">{CART_COPY.left(left!)}</span>
                        <button type="button" className="rt-short__fix" onClick={() => onQuantity(lineKey(line), left!)}>
                          {CART_COPY.reduce(left!)}
                        </button>
                      </div>
                    ) : (
                      (isLow(left) || left === line.quantity) && <span className="rt-left">{CART_COPY.left(left!)}</span>
                    )}
                  </>
                ) : (
                  <span className="rt-warn">{CART_COPY.gone}</span>
                )}
              </div>
              <button type="button" className="rt-link" aria-label={`${CART_COPY.remove} ${line.name}`} onClick={() => onQuantity(lineKey(line), 0)}>
                {CART_COPY.remove}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="rt-buybar">
        {note}
        <div className="rt-total">
          <span>
            {CART_COPY.goods}
            <small className="rt-total__note">{CART_COPY.goodsNote}</small>
          </span>
          <strong>{formatVnd(total)}</strong>
        </div>
        {!orderable && (
          <p className="rt-warn" role="status">
            {CART_COPY.fixFirst}
          </p>
        )}
        <button type="button" className="blk-button blk-button--block" disabled={!orderable} onClick={onCheckout}>
          {CART_COPY.checkout}
        </button>
      </div>
    </>
  );
}
