'use client';
import { CUSTOMER_LAPSED_DAYS, type CustomerOverview, type CustomerRevenueMonth, type CustomerSummary } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../../lib/i18n/provider';
import { api } from '../../../lib/client';
import { Icon } from '../../../components/ui/IconButton';
import { LoadError } from '../../../components/ui/ui';
import { daysAgo, monthLabel, monthTitle, monthTotal, shortVnd, showPhone, trendText } from '../lib/customers';

/** Phần cao nhất của cột, chừa chỗ cho số trên đầu. */
const BAR_AREA_PX = 148;

function RevenueChart({ months }: { months: CustomerRevenueMonth[] }) {
  const t = useTranslations('customers');
  const format = useFormat();
  const { vnd } = format;
  const title = (month: string) => monthTitle(month, t, format);
  const max = Math.max(...months.map(monthTotal), 1);
  const height = (n: number) => (n ? Math.max(Math.round((n / max) * BAR_AREA_PX), 3) : 0);
  return (
    <div className="rev">
      <ul className="rev__plot" aria-label={t('chart.label')}>
        {months.map((m) => (
          <li
            key={m.month} className="rev__month" tabIndex={0}
            aria-label={t('chart.bar', { month: title(m.month), total: vnd(monthTotal(m)), back: vnd(m.fromReturning), fresh: vnd(m.fromNew) })}
          >
            <span className="rev__cap">{shortVnd(monthTotal(m), t, format)}</span>
            {m.fromNew > 0 && <span className="rev__bar rev__bar--new" style={{ height: height(m.fromNew) }} />}
            {m.fromReturning > 0 && <span className="rev__bar" style={{ height: height(m.fromReturning) }} />}
            <span className="rev__tip" aria-hidden="true">
              <strong>{vnd(monthTotal(m))}</strong>
              <span>{title(m.month)}</span>
              <span>{t('chart.backLine', { amount: vnd(m.fromReturning) })}</span>
              <span>{t('chart.freshLine', { amount: vnd(m.fromNew) })}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="rev__axis" aria-hidden="true">{months.map((m) => <span key={m.month}>{monthLabel(m.month, t, format)}</span>)}</div>
      <div className="rev__legend">
        <span>{t('chart.back')}</span>
        <span className="rev__key--new">{t('chart.fresh')}</span>
      </div>
    </div>
  );
}

interface Props {
  merchantId: string;
  /** Màn rộng luôn mở; điện thoại gập lại để danh sách khách hiện ngay. */
  open: boolean;
  /** Số liệu lần trước: có sẵn thì hiện ngay, rồi tải lại ngầm. */
  kept: RefObject<CustomerOverview | undefined>;
  href: (c: CustomerSummary) => string;
  onSeeAll: () => void;
}

/** Số liệu cả cửa hàng, không đổi theo ô tìm hay nhóm đang lọc. */
export function CustomerInsights({ merchantId, open, kept, href, onSeeAll }: Props) {
  const [data, setData] = useState(kept.current);
  const [error, setError] = useState<unknown>();
  const load = useCallback(async () => {
    setError(undefined);
    try {
      kept.current = await api<CustomerOverview>('/api/proxy/manage/customers/overview', { merchantId });
      setData(kept.current);
    } catch (e) {
      setError(e);
    }
  }, [merchantId, kept]);
  useEffect(() => {
    void load();
  }, [load]);

  const t = useTranslations('customers');
  const common = useTranslations('common');
  const format = useFormat();
  const { vnd } = format;
  const trend = data && trendText(data.last30, data.previous30, t, format);
  return (
    <details className="insights" open={open}>
      <summary>{t('insights.summary')} <Icon icon="chevron" /></summary>
      {error ? (
        <LoadError error={error} onRetry={() => void load()} />
      ) : (
        <div className="insights__cards" aria-busy={!data}>
          <section className="card insight" aria-labelledby="insight-revenue">
            <h2 id="insight-revenue">{t('insights.revenue')}</h2>
            {data && trend ? (
              <>
                <div>
                  <p className="insight__total">{vnd(data.last30)}</p>
                  <p className={`insight__trend insight__trend--${trend.tone}`}>{trend.text}</p>
                </div>
                <RevenueChart months={data.months} />
              </>
            ) : (
              <p className="muted">{common('loading')}</p>
            )}
          </section>
          <section className="card insight" aria-labelledby="insight-call">
            <h2 id="insight-call">{t('insights.callBack')}</h2>
            {!data ? (
              <p className="muted">{common('loading')}</p>
            ) : data.callBack.length ? (
              <>
                <p className="insight__trend">{t('insights.callHelp', { days: CUSTOMER_LAPSED_DAYS })}</p>
                <ul className="call-list">
                  {data.callBack.map((c) => (
                    <li key={c.id} data-row={`goi-${c.id}`}>
                      <span>
                        <Link href={href(c)}>{c.name}</Link>
                        <small>{vnd(c.spent)} · {daysAgo(c.lastAt, t)}</small>
                      </span>
                      <a className="customer-call" href={`tel:${c.phone}`} aria-label={t('callName', { name: c.name })} title={t('callPhone', { phone: showPhone(c.phone, t) })}><Icon icon="phone" /></a>
                    </li>
                  ))}
                </ul>
                <div><button type="button" className="btn btn--ghost" onClick={onSeeAll}>{t('insights.seeGroup')}</button></div>
              </>
            ) : (
              <p className="muted">{t('insights.callEmpty', { days: CUSTOMER_LAPSED_DAYS })}</p>
            )}
          </section>
        </div>
      )}
    </details>
  );
}
