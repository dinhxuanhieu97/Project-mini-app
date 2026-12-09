import { formatVnd, type ProductData } from '@saas/blocks';
import { useEffect, useState, type FormEvent } from 'react';
import { lineKey, priceCart, type Cart } from './cart';
import { checkCustomer, loadBankTransfer, submitOrder, type CustomerErrors, type CustomerForm } from './order';
import { ACCOUNT_COPY, CART_COPY } from './shop-copy';
import type { OrderReceipt, PaymentMethod } from '@saas/schema';

interface Props {
  apiUrl: string;
  merchantId: string;
  cart: Cart;
  products: ProductData[];
  form: CustomerForm;
  onForm: (form: CustomerForm) => void;
  onStale: () => void;
  onBackToCart: () => void;
  onPlaced: (ref: string, receipt: OrderReceipt) => void;
  /** Mở trang Chính sách dữ liệu trong app (T6). */
  onPrivacy?: () => void;
}

export function CheckoutScreen({ apiUrl, merchantId, cart, products, form, onForm, onStale, onBackToCart, onPlaced, onPrivacy }: Props) {
  const { rows, total, orderable } = priceCart(cart, products);
  const [errors, setErrors] = useState<CustomerErrors>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [canTransfer, setCanTransfer] = useState(false);
  const [chosen, setChosen] = useState<PaymentMethod>('cod');
  const method: PaymentMethod = canTransfer && total > 0 ? chosen : 'cod';

  useEffect(() => {
    let cancelled = false;
    void loadBankTransfer(apiUrl, merchantId).then((ok) => !cancelled && setCanTransfer(ok));
    return () => {
      cancelled = true;
    };
  }, [apiUrl, merchantId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !orderable) return;
    const found = checkCustomer(form);
    setErrors(found);
    setFailure(undefined);
    if (Object.keys(found).length) return;
    setBusy(true);
    const { note, ...customer } = form;
    const r = await submitOrder(apiUrl, merchantId, {
      clientRef: cart.ref,
      items: cart.lines.map((l) => ({ productId: l.productId, ...(l.variantId ? { variantId: l.variantId } : {}), quantity: l.quantity })),
      customer,
      ...(note.trim() ? { note } : {}),
      expectedTotal: total,
      paymentMethod: method,
    });
    setBusy(false);
    if (r.ok) return onPlaced(cart.ref, r.receipt);
    setFailure(r.message);
    if (r.stale) {
      onStale();
      void loadBankTransfer(apiUrl, merchantId).then(setCanTransfer);
    }
  }

  const field = (name: keyof CustomerForm, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => {
    const error = errors[name as keyof CustomerErrors];
    return (
      <label className="rt-field">
        <span>{label}</span>
        <input {...props} name={name} value={form[name]} aria-invalid={!!error} onChange={(e) => onForm({ ...form, [name]: e.target.value })} />
        {error && <small className="rt-warn">{error}</small>}
      </label>
    );
  };

  return (
    <form className="rt-form" onSubmit={submit} noValidate>
      <div className="rt-scroll">
        <section className="rt-section">
          <h2>{CART_COPY.recipient}</h2>
          {field('name', CART_COPY.name, { autoComplete: 'name', maxLength: 80 })}
          {field('phone', CART_COPY.phone, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: 20 })}
          {field('address', CART_COPY.address, { autoComplete: 'street-address', maxLength: 300, placeholder: CART_COPY.addressHint })}
          {field('note', CART_COPY.note, { maxLength: 500 })}
        </section>
        <section className="rt-section">
          {rows.map(({ line, product, price }) => (
            <div key={lineKey(line)} className="rt-total rt-total--row">
              <span>
                {line.quantity} × {product?.name ?? line.name}
                {line.variant ? ` (${line.variant})` : ''}
              </span>
              <span>{price !== undefined ? formatVnd(price * line.quantity) : '—'}</span>
            </div>
          ))}
        </section>
        <section className="rt-section">
          <h2>{CART_COPY.paymentTitle}</h2>
          {canTransfer && total > 0 ? (
            (['cod', 'bank'] as const).map((m) => (
              <label key={m} className="rt-choice">
                <input type="radio" name="paymentMethod" value={m} checked={method === m} onChange={() => setChosen(m)} />
                <span>{m === 'cod' ? CART_COPY.payment : CART_COPY.bank}</span>
              </label>
            ))
          ) : (
            <p>{CART_COPY.payment}</p>
          )}
          <p className="blk-note">{method === 'bank' ? CART_COPY.bankNote : CART_COPY.paymentNote}</p>
          <p className="blk-note">
            {CART_COPY.privacy}{' '}
            {onPrivacy && (
              <button type="button" className="rt-link rt-link--inline" onClick={onPrivacy}>
                {ACCOUNT_COPY.privacy}
              </button>
            )}
          </p>
        </section>
      </div>
      <div className="rt-buybar">
        {failure && (
          <p className="rt-warn" role="alert">
            {failure}
          </p>
        )}
        {orderable ? (
          <button type="submit" className="blk-button blk-button--block" disabled={busy}>
            {busy ? CART_COPY.sending : `${CART_COPY.checkout} · ${formatVnd(total)}`}
          </button>
        ) : (
          <button type="button" className="blk-button blk-button--block" onClick={onBackToCart}>
            {CART_COPY.viewCart}
          </button>
        )}
      </div>
    </form>
  );
}
