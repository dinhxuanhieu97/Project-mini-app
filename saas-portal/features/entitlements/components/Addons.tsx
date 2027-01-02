'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { grantText, groupAddons, type Addon } from '../lib/addons';
import { showPlans, type PlansView } from '../lib/plans';
import { addonName, planName } from '../lib/usage';
import { markOrderSeen, openOrder, seenOrder, uncertain, type AddonOrder, type PaymentMethod } from '../lib/orders';
import { payPendingOrder, pendingOrderAction } from '../lib/pending-order';
import { ORDER_URL, useAddonOrder } from '../lib/useAddonOrder';
import { creditToVnd, formatCredit, type WalletView } from '../../wallet/lib/wallet';
import { ApiFail, api, FEATURES_CHANGED } from '../../../lib/client';
import { useShop } from '../../../components/layout/Shell';
import { IconButton } from '../../../components/ui/IconButton';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';
import type { Bought } from '../lib/bought';
import { BoughtDialog } from './BoughtDialog';
import { BuyAddon, OrderResult, PayAddon } from './BuyAddon';
import { Plans } from './Plans';

/** Đang nhìn mã trả tiền thì hỏi dày hơn. */
const POLL_OPEN_MS = 4_000;
const POLL_MS = 15_000;

/** Kho tiện ích: mua thêm dung lượng, chi nhánh có hạn. Thiếu Credit thì chuyển khoản ngay tại đây (ADR-008). */
export function Addons() {
  const { shop, isManager } = useShop();
  const t = useTranslations('entitlements');
  const common = useTranslations('common.notice');
  const format = useFormat();
  const [list, setList] = useState<Addon[]>();
  const [plans, setPlans] = useState<PlansView>();
  const [error, setError] = useState<unknown>();
  const [wallet, setWallet] = useState<WalletView>();
  const [done, setDone] = useState<string>();
  /** Vừa mua xong bằng Credit có sẵn. Mua bằng chuyển khoản thì lấy từ đơn. */
  const [bought, setBought] = useState<Bought>();
  /** `pay` = đang xem đơn chờ tiền; còn lại là khóa của món đang định mua. */
  const [dialog, setDialog] = useState<{ pay: string } | { buy: string }>();
  /** Lần mua chưa rõ kết quả: Thử lại gửi đúng giá và cách trả khách đã đồng ý, không theo số vừa tải lại (S591, S594). */
  const [retry, setRetry] = useState<() => void>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [seen, setSeen] = useState<string | null>(null);
  const payingId = dialog && 'pay' in dialog ? dialog.pay : undefined;
  const { order, put, load } = useAddonOrder(shop.id, isManager, payingId ? POLL_OPEN_MS : POLL_MS);
  const payOrder = order?.id === payingId ? order : undefined;

  const loadList = () => api<Addon[]>('/api/proxy/manage/addons', { merchantId: shop.id }).then(setList);
  const loadPlans = () => api<PlansView>('/api/proxy/manage/plans', { merchantId: shop.id }).then(setPlans);
  /** Gói vừa đổi: khung Portal đọc lại để bỏ khóa và lời nhắc. */
  const planChanged = () => window.dispatchEvent(new Event(FEATURES_CHANGED));
  const loadWallet = () => (isManager ? api<WalletView>('/api/proxy/manage/wallet', { merchantId: shop.id }).then(setWallet) : Promise.resolve());

  useEffect(() => {
    setList(undefined);
    setSeen(seenOrder());
    // Chờ cả số dư và gói rồi mới vẽ: hai phần này nằm trên cùng, hiện sau thì đẩy cả danh sách xuống.
    Promise.all([loadWallet().catch(setError), loadPlans().catch(setError)]).then(loadList).catch(setError);
  }, [shop.id]);

  // Tiền vừa về, hoặc mới về một phần: số dư đã khác.
  const paidMark = order && `${order.id}:${order.status}:${order.remainingVnd}`;
  useEffect(() => {
    if (!paidMark) return;
    Promise.all([loadWallet(), loadPlans()]).catch(() => undefined);
    if (order.status === 'done') planChanged();
  }, [paidMark]);

  // Người khác có thể hủy hoặc thay đơn khi hộp đang mở.
  useEffect(() => {
    if (payingId && !payOrder && !busy) setDialog(undefined);
  }, [payingId, payOrder, busy]);

  const nameOf = (o: AddonOrder) => addonName({ key: o.addonKey, name: o.name }, t);
  const waiting = order?.status === 'pending' ? order : undefined;
  const waitingAction = pendingOrderAction(waiting);
  const waitingLabel = t(waitingAction === 'wallet' ? 'buy.confirmWallet' : 'buy.viewCode');
  const confirming = payOrder && pendingOrderAction(payOrder) === 'wallet' ? payOrder : undefined;
  const confirmingPlan = plans?.options.find((option) => option.key === confirming?.addonKey);
  const confirmingPlanInfo = plans?.plans.find((plan) => plan.key === confirmingPlan?.planKey);
  const buyingPlan = dialog && 'buy' in dialog ? plans?.options.find((o) => o.key === dialog.buy) : undefined;
  const selectedPlan = buyingPlan && plans?.plans.find((p) => p.key === buyingPlan.planKey);
  const buying = buyingPlan ?? (dialog && 'buy' in dialog ? list?.find((a) => a.key === dialog.buy) : undefined);

  function open(next: typeof dialog) {
    setFailure(undefined);
    setRetry(undefined);
    setDone(undefined);
    setDialog(next);
  }
  function dismiss(o: AddonOrder) {
    markOrderSeen(o.id);
    setSeen(o.id);
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setFailure(undefined);
    try {
      await work();
    } catch (e) {
      setFailure(e);
      if (e instanceof ApiFail && ['PRICE_CHANGED', 'ADDON_NOT_FOUND', 'PLAN_TOO_FAR', 'PLANS_NOT_ON_SALE'].includes(e.code)) await Promise.all([loadList(), loadPlans()]).catch(() => undefined);
      if (e instanceof ApiFail && e.code === 'PAYMENT_CHANGED') await loadWallet().catch(() => undefined);
      // Có thể đã trừ Credit: giữ hộp mua để khách bấm Thử lại với đúng mã cũ (S591).
      if (uncertain(e)) await Promise.all([loadWallet(), loadList(), loadPlans(), load()]).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  const buy = (a: Pick<Addon, 'key' | 'name' | 'priceCredit'>, method: PaymentMethod): Promise<void> =>
    run(async () => {
      const r = await openOrder(shop.id, a.key, a.priceCredit, method).catch((e) => {
        setRetry(uncertain(e) ? () => () => void buy(a, method) : undefined);
        throw e;
      });
      setRetry(undefined);
      if (r.order) {
        if (r.order.status === 'cancelled' || r.order.status === 'replaced') {
          setDialog(undefined);
          setDone(t('buy.cancelled', { name: nameOf(r.order) }));
          await load();
          return;
        }
        put(r.order);
        setDialog({ pay: r.order.id });
        return;
      }
      // Mua bằng Credit có sẵn: món này đang chờ tiền thì đơn chờ cũng vừa đóng, đã báo ở đây rồi nên không báo lại.
      if (waiting?.addonKey === a.key) {
        dismiss(waiting);
        put(null);
      }
      setDialog(undefined);
      setBought({ key: a.key, name: a.name, grantedUntil: r.grantedUntil! });
      // Món khác vừa dùng tiền trong ví: đơn đang chờ có thể phải trả thêm.
      await Promise.all([loadWallet(), loadPlans(), load()]);
      planChanged();
    });

  const confirmPending = (o: AddonOrder) =>
    run(async () => {
      put(await payPendingOrder(shop.id, o));
    });

  const cancel = (o: AddonOrder) =>
    run(async () => {
      const r = await api<{ order: AddonOrder | null }>(`${ORDER_URL}?id=${o.id}`, { method: 'DELETE', merchantId: shop.id });
      put(r.order);
      if (r.order) return;
      setDialog(undefined);
      setDone(t('buy.cancelled', { name: nameOf(o) }));
    });

  if (!list) return error ? <LoadError error={error} /> : <Loading shape="page" count={3} size="l" />;

  return (
    <div className="stack stack--wide">
      <div className="head head--wrap">
        <h1>{t('shop.title')}</h1>
        <span className="muted">{t(plans?.onSale ? 'plans.subtitle' : 'shop.subtitle')}</span>
      </div>
      {wallet && (
        <div className="alert">
          {t.rich('shop.balance', { amount: creditToVnd(wallet.balance, format), credit: formatCredit(wallet.balance, format), b: (c) => <strong>{c}</strong>, wallet: (c) => <a href="/wallet">{c}</a> })}
        </div>
      )}
      {error ? <ErrorBox error={error} /> : null}
      {failure && !dialog ? <ErrorBox error={failure} /> : null}
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
      {waiting && (
        <div className="alert alert--warn addon-wait">
          <span>{waitingAction === 'wallet'
            ? t.rich('buy.walletReady', { name: nameOf(waiting), b: (c) => <strong>{c}</strong> })
            : t.rich('buy.waiting', { name: nameOf(waiting), amount: format.vnd(waiting.remainingVnd), b: (c) => <strong>{c}</strong> })}
          </span>
          <span className="actions">
            <button type="button" className="btn" disabled={busy} onClick={() => open({ pay: waiting.id })}>
              {waitingLabel}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => { setDone(undefined); void cancel(waiting); }}>
              {t('buy.cancelShort')}
            </button>
          </span>
        </div>
      )}
      {order && !waiting && !payOrder && order.id !== seen && (
        order.status === 'done' ? (
          <StatusNotice onDismiss={() => dismiss(order)}>
            <OrderResult order={order} />
          </StatusNotice>
        ) : (
          <div className="alert alert--warn addon-wait" role="status">
            <span><OrderResult order={order} /></span>
            <IconButton icon="close" tip={common('close')} aria-label={common('closeLabel')} onClick={() => dismiss(order)} />
          </div>
        )
      )}
      {!isManager && <div className="alert">{t('shop.managersOnly')}</div>}
      {plans && showPlans(plans) && (
        <Plans
          view={plans}
          waitingKey={waiting?.addonKey}
          canBuy={isManager && !!wallet && !busy}
          onBuy={(o) => open({ buy: o.key })}
          waitingLabel={waitingLabel}
          onResume={() => { if (waiting) open({ pay: waiting.id }); }}
          onFree={(v) => { setPlans(v); setDone(t('plans.freeDone')); planChanged(); }}
        />
      )}
      <div className="page-cols">
        {groupAddons(list, t).map((g) => (
          <section key={g.title} className="card">
            <h2>{g.title}</h2>
            <ul className="addon-list">
              {g.items.map((a) => (
                <li key={a.key} className="addon">
                  <div>
                    <strong>{addonName(a, t)}</strong>
                    <div className="muted">
                      {grantText(a, t, format)}
                    </div>
                  </div>
                  <div className="addon__buy">
                    <span className="addon__price">
                      <strong>{creditToVnd(a.priceCredit, format)}</strong>
                      <small className="muted">{t('shop.creditPrice', { credit: formatCredit(a.priceCredit, format) })}</small>
                    </span>
                    {waiting?.addonKey === a.key ? (
                      <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => open({ pay: waiting.id })}>
                        {waitingLabel}
                      </button>
                    ) : (
                      <button type="button" className="btn" disabled={!isManager || !wallet || busy} onClick={() => open({ buy: a.key })}>
                        {t('shop.buy')}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {buying && wallet && (
        <BuyAddon
          addon={buying}
          planLabel={selectedPlan && planName(selectedPlan, t)}
          wallet={wallet}
          newExpiresAt={buyingPlan?.newExpiresAt ?? undefined}
          waitingFor={waiting && waiting.addonKey !== buying.key ? nameOf(waiting) : undefined}
          busy={busy}
          error={failure}
          onBuy={(method) => void buy(buying, method)}
          onRetry={retry}
          onClose={() => open(undefined)}
        />
      )}
      {bought && <BoughtDialog bought={bought} plans={plans} onClose={() => setBought(undefined)} />}
      {payOrder?.status === 'done' && (
        <BoughtDialog
          bought={{ key: payOrder.addonKey, name: payOrder.name, grantedUntil: payOrder.grantedUntil! }}
          plans={plans}
          onClose={() => {
            dismiss(payOrder);
            open(undefined);
          }}
        />
      )}
      {confirming && (
        <BuyAddon
          key={confirming.id}
          addon={{ key: confirming.addonKey, name: confirming.name, months: confirming.months, priceCredit: confirming.priceCredit }}
          planLabel={confirmingPlanInfo && planName(confirmingPlanInfo, t)}
          newExpiresAt={confirmingPlan?.newExpiresAt ?? undefined}
          wallet={{ balance: confirming.balanceCredit, emailVerified: wallet?.emailVerified ?? false, topup: null }}
          busy={busy}
          error={failure}
          onBuy={() => void confirmPending(confirming)}
          onClose={() => open(undefined)}
        />
      )}
      {payOrder && !confirming && payOrder.status !== 'done' && (
        <PayAddon
          order={payOrder}
          busy={busy}
          error={failure}
          onCancelOrder={() => void cancel(payOrder)}
          onClose={() => {
            if (!waiting) dismiss(payOrder);
            open(undefined);
          }}
        />
      )}
    </div>
  );
}
