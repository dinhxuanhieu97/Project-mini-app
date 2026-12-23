'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { attention, describe, expiringSoon, expiryText, extraNote, formatAmount, grantSource, level, limitName, percent, planName, type UsageSummary } from '../lib/usage';
import { api } from '../../../lib/client';
import { useFormat } from '../../../lib/i18n/provider';
import { useShop } from '../../../components/layout/Shell';
import { LoadError } from '../../../components/ui/ui';
import { Loading } from '../../../components/ui/Loading';

/** Tài nguyên của cửa hàng: gói và hạn dùng, hạn mức đã dùng, tiện ích còn hạn. Chỉ đọc. */
export function Usage() {
  const { shop } = useShop();
  const t = useTranslations('entitlements');
  const format = useFormat();
  const [data, setData] = useState<UsageSummary>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    setData(undefined);
    api<UsageSummary>('/api/proxy/manage/entitlements/summary', { merchantId: shop.id }).then(setData).catch(setError);
  }, [shop.id]);

  if (error) return <LoadError error={error} />;
  if (!data) return <Loading shape="page" count={8} />;
  const warn = attention(data.limits);
  const now = new Date();

  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>{t('usage.title')}</h1>
        <span className="muted">
          {t('usage.plan', { name: planName(data.plan, t) })} · {data.plan.locked ? t('usage.planExpired') : expiryText(data.plan.expiresAt, t, format)}
        </span>
      </div>
      {warn.length > 0 && (
        <div className={`alert ${warn.some((r) => level(r) === 'full') ? 'alert--error' : ''}`} role="status">
          {warn.map((r) => (
            <div key={r.key}>
              {limitName(r, t)}: {t(`level.${level(r)}`).toLowerCase()} ({describe(r, format)}).
            </div>
          ))}
          <div>{t.rich('usage.needMore', { addons: (c) => <a href="/addons">{c}</a> })}</div>
        </div>
      )}
      <section className="card">
        <ul className="usage-list">
          {data.limits.map((r) => {
            const lv = level(r);
            const note = extraNote(r, t, format);
            return (
              <li key={r.key} className={`usage usage--${lv}`}>
                <div className="usage__head">
                  <strong id={`u-${r.key}`}>{limitName(r, t)}</strong>
                  <span>
                    {describe(r, format)} <small className="muted">· {t(`level.${lv}`)}</small>
                  </span>
                </div>
                <div className="usage__bar" role="progressbar" aria-labelledby={`u-${r.key}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(r)} aria-valuetext={`${describe(r, format)}, ${t(`level.${lv}`).toLowerCase()}`}>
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
          <h2>{t('usage.grants')}</h2>
          <a href="/addons">{t('usage.addons')}</a>
        </div>
        {data.grants.length === 0 ? (
          <p className="muted">{t('usage.noGrants')}</p>
        ) : (
          <ul className="grant-list">
            {data.grants.map((g, i) => (
              <li key={i} className="grant">
                <span>
                  <strong>
                    +{formatAmount(g, g.quota, format)} {limitName(g, t).toLowerCase()}
                  </strong>{' '}
                  <small className="muted">· {grantSource(g.source, t)}</small>
                </span>
                <span className={expiringSoon(g, now) ? 'grant__soon' : 'muted'}>
                  {expiryText(g.expiresAt, t, format)}
                  {expiringSoon(g, now) ? ` · ${t('expiry.soon')}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
