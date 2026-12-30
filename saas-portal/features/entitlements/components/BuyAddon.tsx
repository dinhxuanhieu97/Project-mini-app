'use client';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ErrorBox, InDialog } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { TransferDetails } from '../../wallet/components/TransferDetails';
import { creditToVnd, type WalletView } from '../../wallet/lib/wallet';
import type { Addon } from '../lib/addons';
import { billFor, type AddonOrder, type PaymentMethod } from '../lib/orders';
import { addonName } from '../lib/usage';

export function Dialog({ title, busy, onClose, children, className, lead }: {
  title: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  lead?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  // Đóng trước khi gỡ khỏi trang thì trình duyệt mới trả con trỏ về nút đã mở hộp.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // Không để trình duyệt tự đặt con trỏ vào nút Chép hay nút Mua đầu tiên.
    heading.current?.focus();
    return () => element.close();
  }, []);
  return (
    <InDialog.Provider value>
      <dialog
        ref={dialog}
        className={`release-confirm buy${className ? ` ${className}` : ''}`}
        aria-labelledby={titleId}
        onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
        onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
      >
        <section className="card stack" aria-busy={busy}>
          {lead}
          <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
          {children}
        </section>
      </dialog>
    </InDialog.Provider>
  );
}

/** Bước 1: xem giá, số có sẵn trong ví, số còn phải trả. Đủ Credit thì bấm là mua luôn. */
export function BuyAddon({ addon, wallet, planLabel, newExpiresAt, waitingFor, busy, error, onBuy, onRetry, onClose }: {
  addon: Pick<Addon, 'key' | 'name' | 'months' | 'priceCredit'>;
  wallet: Pick<WalletView, 'balance' | 'emailVerified' | 'topup'>;
  planLabel?: string;
  /** Chỉ có khi mua gói: hạn mới của gói. */
  newExpiresAt?: string;
  /** Tên món khác đang chờ tiền: mua món này thì đơn đó bị thay. */
  waitingFor?: string;
  busy: boolean;
  error: unknown;
  onBuy: (method: PaymentMethod) => void;
  /** Có giá trị là chưa rõ đã trừ tiền chưa: không tính lại hóa đơn theo số dư mới, chỉ mời thử lại. */
  onRetry?: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('entitlements');
  const common = useTranslations('common');
  const format = useFormat();
  const { used, due, left } = billFor(addon.priceCredit, wallet.balance);
  const vnd = (credit: number) => creditToVnd(credit, format);
  const blocked = due > 0 && !wallet.topup;
  const title = planLabel
    ? t('plans.confirmTitle', { name: planLabel, months: addon.months })
    : t('buy.title', { name: addonName(addon, t) });

  return (
    <Dialog title={title} busy={busy} onClose={onClose}>
      {onRetry ? (
        <>
          <p className="alert alert--warn" role="alert">{t('buy.unsure')}</p>
          <div className="actions">
            <button type="button" className="btn" onClick={onRetry} disabled={busy}>
              {busy ? t('shop.processing') : t('buy.retry')}
            </button>
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
              {common('close')}
            </button>
          </div>
        </>
      ) : (
      <>
      {newExpiresAt ? (
        <>
          <p>{t.rich('plans.confirmExpiry', { date: format.date(newExpiresAt), b: (c) => <strong>{c}</strong> })}</p>
          <p>{t('plans.terms')}</p>
        </>
      ) : (
        <p className="muted">{t('buy.term', { months: addon.months })}</p>
      )}
      <dl className="buy-sum">
        <dt>{t('buy.price')}</dt>
        <dd>{vnd(addon.priceCredit)}</dd>
        {used > 0 && (
          <>
            <dt>{t('buy.used')}</dt>
            <dd>−{vnd(used)}</dd>
          </>
        )}
        <dt className="buy-sum__total">{t('buy.due')}</dt>
        <dd className="buy-sum__total">{vnd(due)}</dd>
      </dl>
      <p className="muted">
        {due > 0 ? t('buy.vat') : t('buy.fromWallet', { left: vnd(left) })}
      </p>
      {due > 0 && !blocked && waitingFor && <p className="alert">{t('buy.replaces', { name: waitingFor })}</p>}
      {due === 0 && waitingFor && <p className="alert alert--warn">{t('buy.spends', { name: waitingFor })}</p>}
      {blocked && <p className="alert alert--warn">{t(wallet.emailVerified ? 'buy.closed' : 'buy.verifyFirst')}</p>}
      <ErrorBox error={error} />
      <div className="actions">
        {!blocked && (
          <button type="button" className="btn" onClick={() => onBuy(due > 0 ? 'bank' : 'wallet')} disabled={busy}>
            {busy ? t('shop.processing') : due > 0 ? t('buy.showCode', { amount: vnd(due) }) : t('buy.now')}
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
          {common('close')}
        </button>
      </div>
      </>
      )}
    </Dialog>
  );
}

/** Bước 2: mã trả tiền. Tiền về thì `BoughtDialog` thay hộp này; đơn đóng vì lý do khác thì nói tiền đang ở đâu. */
export function PayAddon({ order, busy, error, onCancelOrder, onClose }: { order: AddonOrder; busy: boolean; error: unknown; onCancelOrder: () => void; onClose: () => void }) {
  const t = useTranslations('entitlements');
  const wallet = useTranslations('wallet.topup');
  const common = useTranslations('common');
  const format = useFormat();
  const name = addonName({ key: order.addonKey, name: order.name }, t);
  const close = (
    <button type="button" className={order.status === 'pending' ? 'btn btn--ghost' : 'btn'} onClick={onClose} disabled={busy}>
      {common('close')}
    </button>
  );

  if (order.status !== 'pending') {
    return (
      <Dialog title={t('buy.notDoneTitle')} onClose={onClose}>
        <p className="alert alert--warn" role="status">
          <OrderResult order={order} />
        </p>
        <div className="actions">{close}</div>
      </Dialog>
    );
  }
  return (
    <Dialog title={t('buy.payTitle', { name })} busy={busy} onClose={onClose}>
      {order.payment ? (
        <>
          {order.receivedVnd > 0 && (
            <p className="alert alert--warn" role="status">
              {t('buy.partial', { received: format.vnd(order.receivedVnd), rest: format.vnd(order.remainingVnd) })}
            </p>
          )}
          <div className="topup topup--pay">
            <img className="topup__qr" src={order.payment.qrUrl} alt={wallet('qr', { amount: format.vnd(order.remainingVnd), content: order.payment.content })} width={220} height={220} />
            <TransferDetails info={order.payment} amount={order.remainingVnd} />
          </div>
          <p>{t('buy.scan')}</p>
          <p role="status">
            <strong>{t('buy.auto')}</strong> {t('buy.until', { time: format.dateMinute(order.expiresAt) })}
          </p>
        </>
      ) : (
        <p className="alert alert--warn">{t('buy.verifyFirst')}</p>
      )}
      <ErrorBox error={error} />
      <div className="actions">
        {close}
        <button type="button" className="btn btn--ghost btn--danger-text" onClick={onCancelOrder} disabled={busy}>
          {t('buy.cancel')}
        </button>
      </div>
    </Dialog>
  );
}

/** Kết quả của đơn đã đóng, một câu, nói rõ tiền đang ở đâu. */
export function OrderResult({ order }: { order: AddonOrder }) {
  const t = useTranslations('entitlements');
  const format = useFormat();
  const name = addonName({ key: order.addonKey, name: order.name }, t);
  if (order.status === 'pending') return null;
  if (order.status === 'cancelled' || order.status === 'replaced') return t('buy.cancelled', { name });
  if (order.status === 'done') return t('shop.done', { name, date: format.date(order.grantedUntil!) });
  return t(`buy.result.${order.status}`, { name });
}
