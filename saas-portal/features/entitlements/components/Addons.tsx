'use client';
import { useEffect, useState } from 'react';
import { formatCredit, grantText, groupAddons, validityText, type Addon } from '../lib/addons';
import { creditToVnd, shortfall, type WalletView } from '../../wallet/lib/wallet';
import { api } from '../../../lib/client';
import { useShop } from '../../../components/layout/Shell';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { viFormat } from '../../../lib/i18n/format';

/** Kho tiện ích: mua thêm dung lượng, chi nhánh có hạn bằng Credit trong ví. */
export function Addons() {
  const { shop, isManager } = useShop();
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
    api<Addon[]>('/api/proxy/manage/addons', { merchantId: shop.id }).then(setList).catch(setError);
    loadBalance().catch(setError);
  }, [shop.id]);

  async function claim(a: Addon) {
    if (!window.confirm(`Mua “${a.name}” với ${formatCredit(a.priceCredit)}? Hiệu lực ${a.months} tháng. Credit sẽ được trừ ngay.`)) return;
    setBusy(a.key);
    setDone(undefined);
    setError(undefined);
    try {
      const r = await api<{ expiresAt: string }>(`/api/proxy/manage/addons/${a.key}/claim`, { method: 'POST', merchantId: shop.id });
      setDone(`Đã mua “${a.name}”, dùng đến ${viFormat.date(r.expiresAt)}. Xem ở trang Tài nguyên.`);
      await loadBalance();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  }

  if (!list) return error ? <LoadError error={error} /> : <p role="status">Đang tải…</p>;

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Kho tiện ích</h1>
        <span className="muted">Mua thêm dung lượng và chi nhánh</span>
      </div>
      {balance !== undefined && (
        <div className="alert">
          Số dư ví: <strong>{formatCredit(balance)}</strong>. <a href="/wallet">Nạp thêm</a>
        </div>
      )}
      {error ? <ErrorBox error={error} /> : null}
      {done && (
        <StatusNotice>
          {done}
        </StatusNotice>
      )}
      {!isManager && <div className="alert">Chỉ chủ cửa hàng hoặc quản trị viên mua được tiện ích.</div>}
      <div className="page-cols">
        {groupAddons(list).map((g) => (
          <section key={g.title} className="card">
            <h2>{g.title}</h2>
            <ul className="addon-list">
              {g.items.map((a) => (
                <li key={a.key} className="addon">
                  <div>
                    <strong>{a.name}</strong>
                    <div className="muted">
                      Thêm {grantText(a)} · {validityText(a)}
                    </div>
                  </div>
                  <div className="addon__buy">
                    <span className="addon__price">
                      <strong>{formatCredit(a.priceCredit)}</strong>
                      <small className="muted">{creditToVnd(a.priceCredit)}, đã gồm VAT</small>
                    </span>
                    {balance !== undefined && shortfall(balance, a.priceCredit) > 0 ? (
                      <span className="addon__short">
                        <a className="btn btn--ghost" href="/wallet">
                          Nạp để mua
                        </a>
                        <small className="muted">Còn thiếu {formatCredit(shortfall(balance, a.priceCredit))}</small>
                      </span>
                    ) : (
                      <button type="button" className="btn" disabled={!isManager || balance === undefined || busy !== undefined} onClick={() => claim(a)}>
                        {busy === a.key ? 'Đang xử lý…' : 'Mua'}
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
