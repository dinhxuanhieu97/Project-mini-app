import { formatVnd, voucherOffer, type BlockData, type ProductData } from '@saas/blocks';
import { GATEWAY_LABELS, isGateway, FULFILLMENT_LABELS, type Fulfillment, type OrderQuote, type OrderReceipt, type PaymentMethod } from '@saas/schema';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { lineKey, priceCart, type Cart } from './cart';
import { MoneyRows } from './MoneyRows';
import { checkCustomer, loadPaymentMethods, loadQuote, submitOrder, type CustomerErrors, type CustomerForm, type PickupChoice } from './order';
import { ACCOUNT_COPY, CART_COPY, GATEWAY_APPS, VOUCHER_COPY } from './shop-copy';
import { VoucherSheet } from './VoucherSheet';
import { markUsedUp, readUses, rememberUse } from './voucher-used';

interface Props {
  apiUrl: string;
  merchantId: string;
  cart: Cart;
  products: ProductData[];
  branches: NonNullable<BlockData['branches']>;
  form: CustomerForm;
  onForm: (form: CustomerForm) => void;
  choice: PickupChoice;
  onChoice: (choice: PickupChoice) => void;
  /** Mã giảm giá khách chọn; có thể chưa hợp với giỏ, lúc đó đơn tính như không có mã. */
  voucher?: string;
  onVoucher: (code: string | undefined) => void;
  /** Bảng chọn mã đang mở; App giữ để nút lùi của máy đóng bảng thay vì rời màn. */
  picking: boolean;
  onPicking: (open: boolean) => void;
  onStale: () => void;
  onBackToCart: () => void;
  onPlaced: (ref: string, receipt: OrderReceipt) => void;
  /** Mở trang Chính sách dữ liệu trong app (T6). */
  onPrivacy?: () => void;
}

/** Khách đổi qua lại cách nhận thì chờ một nhịp rồi mới hỏi lại giá. */
const REQUOTE_MS = 300;

const cartItems = (cart: Cart) => cart.lines.map((l) => ({ productId: l.productId, ...(l.variantId ? { variantId: l.variantId } : {}), quantity: l.quantity }));

/** Số tiền do máy chủ tính. Trong lúc hỏi lại vẫn giữ số cũ (`pending`) để màn hình không nhảy. */
function useQuote({ apiUrl, merchantId, cart, voucher, onStale }: Props, wanted: Fulfillment | undefined) {
  const [attempt, setAttempt] = useState(0);
  const key = `${cart.ref}:${wanted ?? ''}:${voucher ?? ''}:${attempt}`;
  // `answered` khác `key` nghĩa là đang chờ, đúng ngay từ lần vẽ đầu sau khi khách đổi lựa chọn.
  const [state, setState] = useState<{ answered?: string; quote?: OrderQuote; error?: string }>({});
  const latest = useRef({ cart, onStale });
  latest.current = { cart, onStale };
  const first = useRef(true);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(
      () => {
        first.current = false;
        void loadQuote(apiUrl, merchantId, { items: cartItems(latest.current.cart), ...(wanted ? { fulfillment: wanted } : {}), ...(voucher ? { voucherCode: voucher } : {}) }).then((r) => {
          if (cancelled) return;
          if (r.ok) return setState({ answered: key, quote: r.quote });
          setState((s) => ({ answered: key, quote: s.quote, error: r.message }));
          if (r.stale) latest.current.onStale();
        });
      },
      first.current ? 0 : REQUOTE_MS,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [apiUrl, merchantId, key, wanted, voucher]);

  const pending = state.answered !== key;
  return { quote: state.quote, error: pending ? undefined : state.error, pending, reload: () => setAttempt((n) => n + 1) };
}

export function CheckoutScreen(props: Props) {
  const { apiUrl, merchantId, cart, products, branches, form, onForm, choice, onChoice, voucher, onVoucher, picking, onPicking, onStale, onBackToCart, onPlaced, onPrivacy } = props;
  const { orderable } = priceCart(cart, products);
  const { quote, error: quoteError, pending, reload } = useQuote(props, choice.fulfillment);
  const [errors, setErrors] = useState<CustomerErrors & { branch?: string }>({});
  const [rejected, setRejected] = useState(0);
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [methods, setMethods] = useState<PaymentMethod[]>(['cod']);
  const [chosen, setChosen] = useState<PaymentMethod>('cod');
  const [methodsFailed, setMethodsFailed] = useState(false);
  const [methodsLoading, setMethodsLoading] = useState(false);
  const formEl = useRef<HTMLFormElement>(null);

  // Hỏi lại mà lỗi thì giữ danh sách đã tải được, để lựa chọn của khách không lặng lẽ đổi sang trả khi nhận.
  const askMethods = useCallback(() => {
    setMethodsLoading(true);
    void loadPaymentMethods(apiUrl, merchantId).then((m) => {
      if (m) setMethods(m);
      setMethodsFailed(!m);
      setMethodsLoading(false);
    });
  }, [apiUrl, merchantId]);
  useEffect(() => askMethods(), [askMethods]);

  // Ô sai có thể nằm ngoài màn hình: đưa con trỏ tới ô sai đầu tiên.
  // Chỉ khi bấm gửi: đang sửa một ô thì không nhảy sang ô sai khác.
  useEffect(() => {
    if (rejected) formEl.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [rejected]);

  if (!quote) {
    return pending ? (
      <div className="rt-center" role="status">
        <div className="rt-spinner" aria-hidden="true" />
        {CART_COPY.pricing}
      </div>
    ) : (
      <div className="rt-center" role="alert">
        <p className="rt-error__body">{quoteError}</p>
        <button type="button" className="blk-button" onClick={orderable ? reload : onBackToCart}>
          {orderable ? CART_COPY.retry : CART_COPY.viewCart}
        </button>
      </div>
    );
  }

  // Đang hỏi lại thì theo lựa chọn vừa bấm; hỏi xong thì theo máy chủ, vì cửa hàng có thể vừa tắt cách khách chọn.
  const fulfillment = pending || quoteError ? (choice.fulfillment ?? quote.fulfillment) : quote.fulfillment;
  const isPickup = fulfillment === 'pickup';
  const branch = branches.length === 1 ? branches[0] : branches.find((b) => b.id === choice.branchId);
  const method: PaymentMethod = quote.total > 0 && methods.includes(chosen) ? chosen : 'cod';
  const cod = isPickup ? CART_COPY.paymentPickup : CART_COPY.payment;
  const methodLabel = (m: PaymentMethod) => (m === 'cod' ? cod : isGateway(m) ? CART_COPY.gateway(GATEWAY_LABELS[m]) : CART_COPY.bank);
  const methodNote = method === 'bank' ? CART_COPY.bankNote : isGateway(method) ? CART_COPY.gatewayNote(GATEWAY_APPS[method]) : !isPickup && quote.shippingFee === undefined ? CART_COPY.paymentNoteFee : CART_COPY.paymentNote;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || pending || quoteError || !quote || !orderable) return;
    const found = { ...checkCustomer(form, fulfillment), ...(isPickup && branches.length && !branch ? { branch: CART_COPY.pickBranch } : {}) };
    setErrors(found);
    setFailure(undefined);
    if (Object.keys(found).length) return setRejected((n) => n + 1);
    setBusy(true);
    const { note, address, ...customer } = form;
    const r = await submitOrder(apiUrl, merchantId, {
      clientRef: cart.ref,
      items: cartItems(cart),
      customer: isPickup ? customer : { ...customer, address },
      ...(note.trim() ? { note } : {}),
      fulfillment,
      ...(isPickup && branch ? { branchId: branch.id } : {}),
      ...(quote.voucherCode ? { voucherCode: quote.voucherCode } : {}),
      expectedTotal: quote.total,
      paymentMethod: method,
    });
    setBusy(false);
    if (r.ok) {
      if (quote.voucherCode) rememberUse(merchantId, quote.voucherCode, 'used');
      return onPlaced(cart.ref, r.receipt);
    }
    if (r.usedUp && quote.voucherCode) rememberUse(merchantId, quote.voucherCode, 'full');
    setFailure(r.message);
    // Bỏ mã để lần tính tiền sau ra đúng tổng mới; chữ khách đã nhập giữ nguyên.
    if (r.code === 'VOUCHER_INVALID') onVoucher(undefined);
    if (r.stale) {
      onStale();
      reload();
      askMethods();
    }
  }

  function pickVoucher(code: string | undefined) {
    setFailure(undefined);
    onVoucher(code);
    onPicking(false);
  }
  async function tryVoucher(code: string): Promise<string | undefined> {
    const r = await loadQuote(apiUrl, merchantId, { items: cartItems(cart), fulfillment, voucherCode: code });
    if (!r.ok) return r.message;
    if (!r.quote.voucherCode) return r.quote.voucherError ?? VOUCHER_COPY.empty;
    pickVoucher(r.quote.voucherCode);
    return undefined;
  }
  const applied = quote.voucherCode ? (quote.discount ? `${quote.voucherCode} · Giảm ${formatVnd(quote.discount)}` : `${quote.voucherCode} · ${voucherOffer({ type: 'freeship', value: 0 })}`) : undefined;

  const field = (name: keyof CustomerForm, label: string, input: React.InputHTMLAttributes<HTMLInputElement>) => {
    const error = errors[name as keyof CustomerErrors];
    return (
      <label className="rt-field">
        <span>{label}</span>
        <input {...input} name={name} value={form[name]} aria-invalid={!!error} onChange={(e) => (setErrors((x) => ({ ...x, [name]: undefined })), onForm({ ...form, [name]: e.target.value }))} />
        {error && <small className="rt-warn">{error}</small>}
      </label>
    );
  };

  const message = failure ?? quoteError;
  return (
    <>
      <form className="rt-form" ref={formEl} onSubmit={submit} noValidate>
        <div className="rt-scroll">
          <section className="rt-section">
            <h2>{CART_COPY.recipient}</h2>
            {field('name', CART_COPY.name, { autoComplete: 'name', maxLength: 80, required: true, placeholder: CART_COPY.nameHint })}
            {field('phone', CART_COPY.phone, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: 20, required: true, placeholder: CART_COPY.phoneHint })}
            {!isPickup && field('address', CART_COPY.address, { autoComplete: 'street-address', maxLength: 300, required: true, placeholder: CART_COPY.addressHint })}
            {field('note', CART_COPY.note, { maxLength: 500, placeholder: CART_COPY.noteHint })}
          </section>
          {(quote.methods.length > 1 || isPickup) && (
            <section className="rt-section">
              <h2 id="fulfillment-title">{CART_COPY.fulfillmentTitle}</h2>
              {quote.methods.length > 1 ? (
                <div className="rt-choices" role="radiogroup" aria-labelledby="fulfillment-title">
                  {quote.methods.map((m) => (
                    <label key={m} className="rt-choice">
                      <input
                        type="radio"
                        name="fulfillment"
                        value={m}
                        checked={fulfillment === m}
                        disabled={busy}
                        onChange={() => {
                          setErrors({});
                          setFailure(undefined);
                          onChoice({ ...choice, fulfillment: m });
                        }}
                      />
                      <span>{FULFILLMENT_LABELS[m]}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <p>{FULFILLMENT_LABELS.pickup}</p>
              )}
              {isPickup &&
                (branches.length > 1 ? (
                  <div className="rt-branches" role="radiogroup" aria-labelledby="branch-title">
                    <h3 id="branch-title">{CART_COPY.branchTitle}</h3>
                    {branches.map((b) => (
                      <label key={b.id} className="rt-choice rt-choice--top">
                        <input
                          type="radio"
                          name="branch"
                          value={b.id}
                          checked={branch?.id === b.id}
                          disabled={busy}
                          aria-invalid={!!errors.branch && !branch}
                          onChange={() => onChoice({ ...choice, branchId: b.id })}
                        />
                        <BranchText branch={b} />
                      </label>
                    ))}
                    {errors.branch && !branch && (
                      <p className="rt-warn" role="alert">
                        {errors.branch}
                      </p>
                    )}
                  </div>
                ) : branch ? (
                  <div className="rt-pickup">
                    <BranchText branch={branch} />
                  </div>
                ) : (
                  <p className="blk-note">{CART_COPY.noBranch}</p>
                ))}
            </section>
          )}
          <section className="rt-section">
            <h2>{CART_COPY.paymentTitle}</h2>
            {methods.length > 1 && quote.total > 0 ? (
              methods.map((m) => (
                <label key={m} className="rt-choice">
                  <input type="radio" name="paymentMethod" value={m} checked={method === m} onChange={() => setChosen(m)} />
                  <span>{methodLabel(m)}</span>
                </label>
              ))
            ) : (
              <p>{cod}</p>
            )}
            <p className="blk-note">{methodNote}</p>
            {methodsFailed && quote.total > 0 && (
              <div className="rt-notice" role="alert">
                {CART_COPY.methodsFailed}
                <button type="button" className="rt-link rt-retry" disabled={methodsLoading} onClick={askMethods}>
                  {methodsLoading ? CART_COPY.methodsLoading : CART_COPY.retry}
                </button>
              </div>
            )}
          </section>
          {/* Máy chủ chỉ gửi `vouchers` khi cửa hàng có mã, nên cửa hàng không dùng mã thì khách không thấy dòng này. */}
          {(quote.vouchers || quote.voucherError || applied) && (
            <section className="rt-section">
              <button type="button" className="rt-vc-row" aria-haspopup="dialog" disabled={busy} onClick={() => onPicking(true)}>
                <span>{VOUCHER_COPY.row}</span>
                <span>
                  {applied ?? VOUCHER_COPY.choose}
                  <span aria-hidden="true">{'\u00a0›'}</span>
                </span>
              </button>
              {quote.voucherError && voucher && !pending && (
                <p className="rt-notice" role="status">
                  {quote.voucherError}
                </p>
              )}
            </section>
          )}
          <section className={`rt-section${pending || quoteError ? ' rt-stale' : ''}`} aria-busy={pending}>
            <h2>{CART_COPY.orderTitle}</h2>
            {quote.lines.map((l, n) => (
              <div key={`${lineKey(l)}:${n}`} className="rt-total rt-total--row">
                <span>
                  {l.quantity} × {l.name}
                  {l.variant ? ` (${l.variant})` : ''}
                </span>
                <span>{formatVnd(l.price * l.quantity)}</span>
              </div>
            ))}
            <MoneyRows money={quote} />
            <div role="status">
              {!pending &&
                quote.notices.map((n) => (
                  <p key={n} className="rt-notice">
                    {n}
                  </p>
                ))}
            </div>
          </section>
          <p className="rt-section blk-note">
            {isPickup ? CART_COPY.privacyPickup : CART_COPY.privacy}{' '}
            {onPrivacy && (
              <button type="button" className="rt-link rt-link--inline" onClick={onPrivacy}>
                {ACCOUNT_COPY.privacy}
              </button>
            )}
          </p>
        </div>
        <div className="rt-buybar">
          {message && (
            <p className="rt-warn" role="alert">
              {message}
            </p>
          )}
          {!orderable ? (
            <button type="button" className="blk-button blk-button--block" onClick={onBackToCart}>
              {CART_COPY.viewCart}
            </button>
          ) : quoteError ? (
            <button type="button" className="blk-button blk-button--block" onClick={reload}>
              {CART_COPY.retry}
            </button>
          ) : (
            <button type="submit" className="blk-button blk-button--block" disabled={busy || pending}>
              {busy ? CART_COPY.sending : pending ? CART_COPY.pricing : `${CART_COPY.checkout} · ${formatVnd(quote.total)}`}
            </button>
          )}
        </div>
      </form>
      {picking && <VoucherSheet offers={markUsedUp(quote.vouchers ?? [], readUses(merchantId), quote.voucherCode)} current={quote.voucherCode} onTry={tryVoucher} onPick={pickVoucher} onClose={() => onPicking(false)} />}
    </>
  );
}

function BranchText({ branch: b }: { branch: NonNullable<BlockData['branches']>[number] }) {
  return (
    <span className="rt-branch">
      <b>{b.name}</b>
      <span>{b.address}</span>
      {b.hours && <small>{b.hours}</small>}
    </span>
  );
}
