'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { grantText, groupAddons, type Addon } from '../lib/addons';
import { addonName } from '../lib/usage';
import { creditToVnd, formatCredit, shortfall, type WalletView } from '../../wallet/lib/wallet';
import { api } from '../../../lib/client';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { useFormat } from '../../../lib/i18n/provider';
import { Loading } from '../../../components/ui/Loading';

/** Kho tiện ích: mua thêm dung lượng, chi nhánh có hạn bằng Credit trong ví. */
export function Addons() {
  const { shop, isManager } = useShop();
  const t = useTranslations('entitlements');
  const format = useFormat();
  const [list, setList] = useState<Addon[]>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState<string>();
  const [done, setDone] = useState<string>();
  const [balance, setBalance] = useState<number>();

  const loadBalance = () =>
    isManager
      ? api<WalletView>('/api/proxy/manage/wallet', { merchantId: shop.id }).then((w) => setBalance(w.balance))
      : Promise.resolve();

  useEffect(() => {
    setList(undefined);
    // Chờ cả số dư rồi mới vẽ: số dư nằm trên cùng, hiện sau thì đẩy cả danh sách xuống.
    Promise.all([api<Addon[]>('/api/proxy/manage/addons', { merchantId: shop.id }), loadBalance().catch(setError)]).then(([addons]) => setList(addons), setError);
  }, [shop.id]);

  async function claim(a: Addon) {
    if (!window.confirm(t('shop.confirm', { name: addonName(a, t), price: formatCredit(a.priceCredit, format), months: a.months }))) return;
    setBusy(a.key);
    setDone(undefined);
    setError(undefined);
    try {
      const r = await api<{ expiresAt: string }>(`/api/proxy/manage/addons/${a.key}/claim`, { method: 'POST', merchantId: shop.id });
      setDone(t('shop.done', { name: addonName(a, t), date: format.date(r.expiresAt) }));
      await loadBalance();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  }

  if (!list) return error ? <LoadError error={error} /> : <Loading shape="page" count={3} size="l" />;

  return (
    <div className="stack stack--wide">
      <div className="head head--wrap">
        <h1>{t('shop.title')}</h1>
        <span className="muted">{t('shop.subtitle')}</span>
      </div>
      {balance !== undefined && (
        <div className="alert">
          {t.rich('shop.balance', { balance: formatCredit(balance, format), b: (c) => <strong>{c}</strong>, wallet: (c) => <a href="/wallet">{c}</a> })}
        </div>
      )}
      {error ? <ErrorBox error={error} /> : null}
      {done && (
        <StatusNotice>
          {done}
        </StatusNotice>
      )}
      {!isManager && <div className="alert">{t('shop.managersOnly')}</div>}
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
                      <strong>{formatCredit(a.priceCredit, format)}</strong>
                      <small className="muted">{t('shop.vatIncluded', { amount: creditToVnd(a.priceCredit, format) })}</small>
                    </span>
                    {balance !== undefined && shortfall(balance, a.priceCredit) > 0 ? (
                      <span className="addon__short">
                        <a className="btn btn--ghost" href="/wallet">
                          {t('shop.topupToBuy')}
                        </a>
                        <small className="muted">{t('shop.short', { amount: formatCredit(shortfall(balance, a.priceCredit), format) })}</small>
                      </span>
                    ) : (
                      <button type="button" className="btn" disabled={!isManager || balance === undefined || busy !== undefined} onClick={() => claim(a)}>
                        {busy === a.key ? t('shop.processing') : t('shop.buy')}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
