'use client';
import { CUSTOMER_LAPSED_DAYS, type CustomerOverview, type CustomerRevenueMonth, type CustomerSummary } from '@saas/schema';
import Link from 'next/link';
import { useCallback, useEffect, useState, type RefObject } from 'react';
import { api } from '../../../lib/client';
import { Icon } from '../../../components/ui/IconButton';
import { LoadError } from '../../../components/ui/ui';
import { daysAgo, monthLabel, monthTitle, monthTotal, shortVnd, showPhone, trendText, vnd } from '../lib/customers';

/** Phần cao nhất của cột, chừa chỗ cho số trên đầu. */
const BAR_AREA_PX = 148;

function RevenueChart({ months }: { months: CustomerRevenueMonth[] }) {
  const max = Math.max(...months.map(monthTotal), 1);
  const height = (n: number) => (n ? Math.max(Math.round((n / max) * BAR_AREA_PX), 3) : 0);
  return (
    <div className="rev">
      <ul className="rev__plot" aria-label="Doanh thu từng tháng">
        {months.map((m) => (
          <li
            key={m.month} className="rev__month" tabIndex={0}
            aria-label={`${monthTitle(m.month)}: tổng ${vnd(monthTotal(m))}, khách quay lại ${vnd(m.fromReturning)}, khách mới ${vnd(m.fromNew)}`}
          >
            <span className="rev__cap">{shortVnd(monthTotal(m))}</span>
            {m.fromNew > 0 && <span className="rev__bar rev__bar--new" style={{ height: height(m.fromNew) }} />}
            {m.fromReturning > 0 && <span className="rev__bar" style={{ height: height(m.fromReturning) }} />}
            <span className="rev__tip" aria-hidden="true">
              <strong>{vnd(monthTotal(m))}</strong>
              <span>{monthTitle(m.month)}</span>
              <span>Khách quay lại: {vnd(m.fromReturning)}</span>
              <span>Khách mới: {vnd(m.fromNew)}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="rev__axis" aria-hidden="true">{months.map((m) => <span key={m.month}>{monthLabel(m.month)}</span>)}</div>
      <div className="rev__legend">
        <span>Khách quay lại</span>
        <span className="rev__key--new">Khách mới</span>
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

  const trend = data && trendText(data.last30, data.previous30);
  return (
    <details className="insights" open={open}>
      <summary>Doanh thu và khách nên gọi lại <Icon icon="chevron" /></summary>
      {error ? (
        <LoadError error={error} onRetry={() => void load()} />
      ) : (
        <div className="insights__cards" aria-busy={!data}>
          <section className="card insight" aria-labelledby="insight-revenue">
            <h2 id="insight-revenue">Doanh thu từ khách, 30 ngày qua</h2>
            {data && trend ? (
              <>
                <div>
                  <p className="insight__total">{vnd(data.last30)}</p>
                  <p className={`insight__trend insight__trend--${trend.tone}`}>{trend.text}</p>
                </div>
                <RevenueChart months={data.months} />
              </>
            ) : (
              <p className="muted">Đang tải…</p>
            )}
          </section>
          <section className="card insight" aria-labelledby="insight-call">
            <h2 id="insight-call">Nên gọi lại</h2>
            {!data ? (
              <p className="muted">Đang tải…</p>
            ) : data.callBack.length ? (
              <>
                <p className="insight__trend">Từng mua nhưng hơn {CUSTOMER_LAPSED_DAYS} ngày chưa đặt lại.</p>
                <ul className="call-list">
                  {data.callBack.map((c) => (
                    <li key={c.id} data-row={`goi-${c.id}`}>
                      <span>
                        <Link href={href(c)}>{c.name}</Link>
                        <small>{vnd(c.spent)} · {daysAgo(c.lastAt)}</small>
                      </span>
                      <a className="customer-call" href={`tel:${c.phone}`} aria-label={`Gọi ${c.name}`} title={`Gọi ${showPhone(c.phone)}`}><Icon icon="phone" /></a>
                    </li>
                  ))}
                </ul>
                <div><button type="button" className="btn btn--ghost" onClick={onSeeAll}>Xem cả nhóm này</button></div>
              </>
            ) : (
              <p className="muted">Chưa có ai cần gọi lại. Khách từng mua mà hơn {CUSTOMER_LAPSED_DAYS} ngày chưa quay lại sẽ hiện ở đây.</p>
            )}
          </section>
        </div>
      )}
    </details>
  );
}
