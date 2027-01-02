'use client';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ApiFail, api } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox } from '../../../components/ui/ui';
import { creditToVnd, formatCredit } from '../../wallet/lib/wallet';
import { compareRows, isExtension, planSavings, planStatus, type PlanOption, type PlansView } from '../lib/plans';
import { addonName, expiryText, formatAmount, limitName, planName } from '../lib/usage';
import { Dialog } from './BuyAddon';

/** Gói của cửa hàng: đang dùng gói nào, mua hoặc gia hạn, về Miễn phí khi đã hết hạn. */
export function Plans({ view, waitingKey, waitingLabel, canBuy, onBuy, onResume, onFree }: {
  view: PlansView;
  /** Món đang chờ tiền. */
  waitingKey?: string;
  waitingLabel: string;
  canBuy: boolean;
  onBuy: (o: PlanOption) => void;
  onResume: () => void;
  onFree: (v: PlansView) => void;
}) {
  const { shop } = useShop();
  const t = useTranslations('entitlements');
  const format = useFormat();
  const [leaving, setLeaving] = useState(false);
  const { current } = view;
  const rows = compareRows(view, t, format);
  const hasComparison = rows.length > 0 || view.onSale;
  const status = planStatus(current, new Date());
  const badge = { active: 'badge--done', soon: 'badge--soon', expired: 'badge--overdue' };
  const column = (key: string) => key === 'ban-hang' ? 'num plans__selling' : 'num';

  return (
    <section className="card stack plans" id="goi" aria-label={t('plans.title')}>
      <header className="plans__current">
        <h2>{t('usage.plan', { name: planName(current, t) })}</h2>
        <span className={`badge ${badge[status]}`}>{t(`plans.status.${status}`)}</span>
        <span className="plans__expiry">
          {current.expiresAt ? (
            <time dateTime={current.expiresAt}>
              {status === 'expired' ? t('plans.expiredOn', { date: format.date(current.expiresAt) }) : expiryText(current.expiresAt, t, format)}
            </time>
          ) : t('expiry.never')}
        </span>
      </header>
      {(hasComparison || view.options.length > 0) && (
        <div className="plans__body">
          {view.options.length > 0 && (
            <ul className="plans__options">
              {view.options.map((o) => {
                const saving = planSavings(view.options, o);
                return (
                  <li key={o.key} className="plan-option">
                    <h3>{addonName(o, t)}</h3>
                    <div className="addon__price">
                      <strong>{creditToVnd(o.priceCredit, format)}</strong>
                      <small className="muted">{t('shop.creditPrice', { credit: formatCredit(o.priceCredit, format) })}</small>
                    </div>
                    <p id={`expiry-${o.key}`}>
                      {o.newExpiresAt ? t('plans.newExpiry', { date: format.date(o.newExpiresAt) }) : t('plans.tooFar')}
                    </p>
                    {saving !== null && (
                      <p className="plan-option__saving">
                        {t.rich('plans.saving', { amount: creditToVnd(saving, format), b: (c) => <strong>{c}</strong> })}
                      </p>
                    )}
                    {waitingKey === o.key ? (
                      <button type="button" className="btn btn--ghost" onClick={onResume} disabled={!canBuy}>{waitingLabel}</button>
                    ) : (
                      <button
                        type="button"
                        className={o.months === 12 ? 'btn' : 'btn btn--ghost'}
                        disabled={!canBuy || !o.newExpiresAt}
                        aria-describedby={`expiry-${o.key}`}
                        onClick={() => onBuy(o)}
                      >
                        {t(isExtension(view, o) ? 'plans.extend' : 'plans.buy', { months: o.months })}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {hasComparison && (
            <div className="plans__compare">
              {rows.length > 0 && (
                <div className="table-scroll">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">{t('plans.compare')}</th>
                        {view.plans.map((p) => <th key={p.key} scope="col" className={column(p.key)}>{planName(p, t)}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.key}>
                          <th scope="row">{r.label}</th>
                          {view.plans.map((p, i) => <td key={p.key} className={column(p.key)}>{r.values[i]}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {view.onSale && <p className="muted">{t('plans.publish')}</p>}
            </div>
          )}
        </div>
      )}
      {current.locked && shop.role === 'OWNER' && (
        <div className="actions">
          <button type="button" className="btn btn--ghost" onClick={() => setLeaving(true)}>{t('plans.toFree')}</button>
        </div>
      )}
      {leaving && <ToFree view={view} onClose={() => setLeaving(false)} onDone={(v) => { setLeaving(false); onFree(v); }} />}
    </section>
  );
}

/** Nói rõ còn gì, mất gì rồi mới đổi. Đang mở cửa hàng miễn phí khác thì hỏi thêm: giữ cửa hàng nào. */
function ToFree({ view, onClose, onDone }: { view: PlansView; onClose: () => void; onDone: (v: PlansView) => void }) {
  const { shop } = useShop();
  const t = useTranslations('entitlements');
  const common = useTranslations('common');
  const format = useFormat();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  /** Câu máy chủ trả về, có tên cửa hàng đang mở kia. */
  const [choose, setChoose] = useState<string>();

  async function go(keep?: 'this' | 'other') {
    setBusy(true);
    setError(undefined);
    try {
      onDone(await api<PlansView>('/api/proxy/manage/plans/free', { method: 'POST', json: keep ? { keep } : {}, merchantId: shop.id }));
    } catch (e) {
      if (e instanceof ApiFail && e.code === 'PLAN_FREE_ONE_SHOP') setChoose(e.message);
      else setError(e);
      setBusy(false);
    }
  }

  return (
    <Dialog title={t('plans.freeTitle')} busy={busy} onClose={onClose}>
      {choose ? (
        <p className="alert alert--warn" role="status">{choose}</p>
      ) : (
        <>
          <p>{t('plans.freeKeeps')}</p>
          {view.overFree.length > 0 && (
            <>
              <p>{t('plans.freeOver')}</p>
              <ul className="plans__over">
                {view.overFree.map((r) => (
                  <li key={r.key}>
                    <strong>{limitName(r, t)}</strong>
                    <span>{t('plans.overRow', { used: formatAmount(r, r.used, format), quota: formatAmount(r, r.quota, format) })}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <ErrorBox error={error} />
      <div className="actions">
        {choose ? (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => void go('this')}>{t('plans.keepThis')}</button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void go('other')}>{t('plans.keepOther')}</button>
          </>
        ) : (
          <button type="button" className="btn" disabled={busy} onClick={() => void go()}>{busy ? t('shop.processing') : t('plans.toFree')}</button>
        )}
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onClose}>{common('close')}</button>
      </div>
    </Dialog>
  );
}
