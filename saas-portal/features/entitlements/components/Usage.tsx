'use client';
import { useEffect, useState } from 'react';
import { LEVEL_TEXT, attention, describe, expiringSoon, expiryText, extraNote, formatAmount, grantSource, level, percent, type UsageSummary } from '../lib/usage';
import { api } from '../../../lib/client';
import { useShop } from '../../../components/layout/Shell';
import { LoadError } from '../../../components/ui/ui';

/** Tài nguyên của cửa hàng: gói và hạn dùng, hạn mức đã dùng, tiện ích còn hạn. Chỉ đọc. */
export function Usage() {
  const { shop } = useShop();
  const [data, setData] = useState<UsageSummary>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    setData(undefined);
    api<UsageSummary>('/api/proxy/manage/entitlements/summary', { merchantId: shop.id }).then(setData).catch(setError);
  }, [shop.id]);

  if (error) return <LoadError error={error} />;
  if (!data) return <p role="status">Đang tải…</p>;
  const warn = attention(data.limits);
  const now = new Date();

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Tài nguyên</h1>
        <span className="muted">
          Gói {data.plan.name} · {data.plan.locked ? 'Đã hết hạn' : expiryText(data.plan.expiresAt)}
        </span>
      </div>
      {warn.length > 0 && (
        <div className={`alert ${warn.some((r) => level(r) === 'full') ? 'alert--error' : ''}`} role="status">
          {warn.map((r) => (
            <div key={r.key}>
              {r.label}: {LEVEL_TEXT[level(r)].toLowerCase()} ({describe(r)}).
            </div>
          ))}
          <div>Cần thêm hạn mức: xem <a href="/addons">Kho tiện ích</a>.</div>
        </div>
      )}
      <section className="card">
        <ul className="usage-list">
          {data.limits.map((r) => {
            const lv = level(r);
            const note = extraNote(r);
            return (
              <li key={r.key} className={`usage usage--${lv}`}>
                <div className="usage__head">
                  <strong id={`u-${r.key}`}>{r.label}</strong>
                  <span>
                    {describe(r)} <small className="muted">· {LEVEL_TEXT[lv]}</small>
                  </span>
                </div>
                <div className="usage__bar" role="progressbar" aria-labelledby={`u-${r.key}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(r)} aria-valuetext={`${describe(r)}, ${LEVEL_TEXT[lv].toLowerCase()}`}>
                  <span style={{ width: `${percent(r)}%` }} />
                </div>
                {note && <small className="muted">{note}</small>}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card">
        <div className="head">
          <h2>Tiện ích còn hạn</h2>
          <a href="/addons">Kho tiện ích</a>
        </div>
        {data.grants.length === 0 ? (
          <p className="muted">Chưa có tiện ích nào. Cần thêm dung lượng hay chi nhánh thì nhận ở Kho tiện ích.</p>
        ) : (
          <ul className="grant-list">
            {data.grants.map((g, i) => (
              <li key={i} className="grant">
                <span>
                  <strong>
                    +{formatAmount(g, g.quota)} {g.label.toLowerCase()}
                  </strong>{' '}
                  <small className="muted">· {grantSource(g.source)}</small>
                </span>
                <span className={expiringSoon(g, now) ? 'grant__soon' : 'muted'}>
                  {expiryText(g.expiresAt)}
                  {expiringSoon(g, now) ? ' · sắp hết hạn' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
