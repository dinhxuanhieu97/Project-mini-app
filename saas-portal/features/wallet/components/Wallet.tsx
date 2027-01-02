'use client';
import { useEffect, useReducer } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { TOPUP_PRESETS, creditsFor, formatCredit, formatDelta, ledgerKind, parseAmount, type WalletView } from '../lib/wallet';
import { initialWallet, walletLoad, walletQr } from '../lib/walletLoad';
import { BillingSection } from './BillingSection';
import { TransferDetails } from './TransferDetails';
import { useAddonOrder } from '../../entitlements/lib/useAddonOrder';
import { addonName } from '../../entitlements/lib/usage';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

/** Ví Credit: số dư, nạp bằng chuyển khoản (tự đối soát), lịch sử biến động. Chỉ OWNER/ADMIN. */
export function Wallet() {
  const { shop, isManager } = useShop();
  const t = useTranslations('wallet');
  if (!isManager) return <div className="alert">{t('managersOnly')}</div>;
  return <ShopWallet key={shop.id} merchantId={shop.id} />;
}

function ShopWallet({ merchantId }: { merchantId: string }) {
  const t = useTranslations('wallet');
  const addons = useTranslations('entitlements');
  const ex = useTranslations('common.example');
  const format = useFormat();
  const { order } = useAddonOrder(merchantId, true, 15_000);
  const [state, dispatch] = useReducer(walletLoad, format.number(500_000), initialWallet);
  const { input, data, request, error, status } = state;
  const amount = parseAmount(input);
  const validAmount = request.amount;
  const checking = status === 'pending' && request.manual;
  const qrUrl = walletQr(state);
  const setInput = (input: string) => dispatch({ type: 'edit', input });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const query = request.amount ? `?amount=${request.amount}` : '';
        const data = await api<WalletView>(`/api/proxy/manage/wallet${query}`, { merchantId });
        if (active) dispatch({ type: 'success', request, data });
      } catch (error) {
        if (active) dispatch({ type: 'failure', request, error });
      }
    }, request.manual ? 0 : 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [merchantId, request]);

  if (!data) return error ? <LoadError error={error} /> : <Loading shape="page" count={3} size="l" />;

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
        <span className="muted">{t('rate')}</span>
      </div>
      {error ? <ErrorBox error={error} /> : null}
      {order?.status === 'pending' && (
        <div className="alert alert--warn">
          {t.rich('waiting', { name: addonName({ key: order.addonKey, name: order.name }, addons), addons: (c) => <a href="/addons">{c}</a> })}
        </div>
      )}
      <div className="page-cols">
        <div className="stack">
          <section className="card wallet-balance">
            <span className="muted">{t('balance')}</span>
            <strong className="wallet-balance__value">{formatCredit(data.balance, format)}</strong>
            <a href="/addons">{t('useForAddons')}</a>
          </section>

          <section className="card">
            <h2>{t('topup.title')}</h2>
            {!data.emailVerified ? (
              <p className="muted">{t('topup.verifyFirst')}</p>
            ) : !data.topup ? (
              <p className="muted">{t('topup.closed')}</p>
            ) : (
              <div className="topup">
                <div className="stack">
                  <label className="field">
                    <span>{t('topup.amount')}</span>
                    <input inputMode="numeric" placeholder={ex('amount')} value={input} onChange={(e) => setInput(e.target.value)} aria-invalid={amount !== null && Number.isNaN(amount)} />
                  </label>
                  {amount !== null && Number.isNaN(amount) ? (
                    <small className="field-error">{t('topup.invalid', { example: format.number(500_000) })}</small>
                  ) : (
                    validAmount && <small className="muted">{t('topup.receive', { credit: formatCredit(creditsFor(validAmount), format) })}</small>
                  )}
                  <div className="topup__presets">
                    {TOPUP_PRESETS.map((p) => (
                      <button key={p} type="button" className="btn btn--ghost" aria-pressed={validAmount === p} onClick={() => setInput(format.number(p))}>
                        {format.number(p)}
                      </button>
                    ))}
                  </div>
                  <TransferDetails info={data.topup} />
                  <p className="muted">
                    {t('topup.contentHelp')}
                  </p>
                  <p className="muted">
                    {t('topup.invoiceHelp')}
                  </p>
                  <div>
                    <button type="button" className="btn" onClick={() => dispatch({ type: 'recheck' })} disabled={checking}>
                      {checking ? t('topup.checking') : t('topup.recheck')}
                    </button>
                  </div>
                </div>
                {validAmount && qrUrl && <img className="topup__qr" src={qrUrl} alt={t('topup.qr', { amount: format.vnd(validAmount), content: data.topup.content })} width={220} height={220} />}
              </div>
            )}
          </section>
        </div>
        <BillingSection />
        <section className="card table-scroll">
          <h2>{t('history.title')}</h2>
          {data.ledger.length === 0 ? (
            <p className="muted">{t('history.empty')}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('history.time')}</th>
                  <th>{t('history.kind')}</th>
                  <th>{t('history.note')}</th>
                  <th className="num">{t('history.delta')}</th>
                  <th className="num">{t('balance')}</th>
                </tr>
              </thead>
              <tbody>
                {data.ledger.map((l) => (
                  <tr key={l.id}>
                    <td>{format.dateTime(l.createdAt)}</td>
                    <td>{t(`kind.${ledgerKind(l)}`)}</td>
                    <td>{l.note}</td>
                    <td className={`num ${l.delta > 0 ? 'wallet-in' : ''}`}>{formatDelta(l.delta, format)}</td>
                    <td className="num">{format.number(l.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
