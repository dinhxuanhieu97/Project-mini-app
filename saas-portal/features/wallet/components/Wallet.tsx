'use client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { api } from '../../../lib/client';
import { TOPUP_PRESETS, creditsFor, formatCredit, formatDelta, parseAmount, type WalletView } from '../lib/wallet';
import { BillingSection } from './BillingSection';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

/** Ví Credit: số dư, nạp bằng chuyển khoản (tự đối soát), lịch sử biến động. Chỉ OWNER/ADMIN. */
export function Wallet() {
  const { shop, isManager } = useShop();
  const t = useTranslations('wallet');
  const format = useFormat();
  const [data, setData] = useState<WalletView>();
  const [error, setError] = useState<unknown>();
  const [input, setInput] = useState(() => format.number(500_000));
  const [checking, setChecking] = useState(false);
  const amount = parseAmount(input);
  const validAmount = amount !== null && !Number.isNaN(amount) ? amount : undefined;

  const load = useCallback(
    (n?: number) => api<WalletView>(`/api/proxy/manage/wallet${n ? `?amount=${n}` : ''}`, { merchantId: shop.id }),
    [shop.id],
  );

  useEffect(() => {
    if (!isManager) return;
    const timer = setTimeout(() => load(validAmount).then(setData).catch(setError), 300);
    return () => clearTimeout(timer);
  }, [load, validAmount, isManager]);

  async function recheck() {
    setChecking(true);
    try {
      setData(await load(validAmount));
      setError(undefined);
    } catch (e) {
      setError(e);
    } finally {
      setChecking(false);
    }
  }

  if (!isManager) return <div className="alert">{t('managersOnly')}</div>;
  if (!data) return error ? <LoadError error={error} /> : <Loading shape="page" count={3} size="l" />;

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('title')}</h1>
        <span className="muted">{t('rate')}</span>
      </div>
      {error ? <ErrorBox error={error} /> : null}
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
                    <input inputMode="numeric" value={input} onChange={(e) => setInput(e.target.value)} aria-invalid={amount !== null && Number.isNaN(amount)} />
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
                  <dl className="topup__info">
                    <dt>{t('topup.bank')}</dt>
                    <dd>{data.topup.bankCode}</dd>
                    <dt>{t('topup.account')}</dt>
                    <dd>
                      <strong>{data.topup.accountNumber}</strong>
                    </dd>
                    <dt>{t('topup.holder')}</dt>
                    <dd>{data.topup.accountName}</dd>
                    <dt>{t('topup.content')}</dt>
                    <dd>
                      <strong className="topup__code">{data.topup.content}</strong>{' '}
                      <button type="button" className="btn btn--ghost" onClick={() => navigator.clipboard?.writeText(data.topup!.content)}>
                        {t('topup.copy')}
                      </button>
                    </dd>
                  </dl>
                  <p className="muted">
                    {t('topup.contentHelp')}
                  </p>
                  <p className="muted">
                    {t('topup.invoiceHelp')}
                  </p>
                  <div>
                    <button type="button" className="btn" onClick={recheck} disabled={checking}>
                      {checking ? t('topup.checking') : t('topup.recheck')}
                    </button>
                  </div>
                </div>
                {validAmount && <img className="topup__qr" src={data.topup.qrUrl} alt={t('topup.qr', { amount: format.vnd(validAmount), content: data.topup.content })} width={220} height={220} />}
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
                    <td>{t(`kind.${l.kind}`)}</td>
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
