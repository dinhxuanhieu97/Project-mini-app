'use client';
import { useTranslations } from 'use-intl';
import { PAGE_SIZES } from '@saas/schema';
import { useFormat } from '../../lib/i18n/provider';
import { pageCells, pageRange } from '../../lib/pagination';
import { Icon } from './IconButton';
import { SelectMenu } from './SelectMenu';

interface Props {
  page: number;
  size: number;
  total: number;
  /** Thứ đang đếm; mỗi thứ một câu riêng vì số nhiều và lượng từ khác nhau theo ngôn ngữ. */
  noun: 'customers' | 'orders' | 'bookings' | 'feedback' | 'dossiers' | 'vouchers';
  disabled?: boolean;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}

/** Chân bảng dùng chung: số đếm bên trái, số trang ở giữa, số dòng mỗi trang bên phải. Hẹp thì còn "‹ 2 / 4 ›". */
export function Pagination({ page, size, total, noun, disabled, onPage, onSize }: Props) {
  const t = useTranslations('common.pagination');
  const { number } = useFormat();
  if (!total) return null;
  const { first, last, pages } = pageRange(page, size, total);
  // Không dùng thuộc tính disabled lúc đang tải: trình duyệt sẽ làm mất vị trí bàn phím.
  const go = (to: number) => !disabled && to !== page && onPage(to);
  return (
    <div className="pager-wrap">
      <div className="pager">
        <p className="pager__count" role="status">
          {t.rich(`count.${noun}`, { first, last, total, range: (text) => <span className="pager__range">{text}</span> })}
        </p>
        {pages > 1 && (
          <nav className="pager__nav" aria-label={t('label')}>
            <button type="button" className="pager__cell pager__prev" aria-label={t('previous')} disabled={page === 1} onClick={() => go(page - 1)}><Icon icon="chevron" /></button>
            {pageCells(page, pages).map((c, i) =>
              c === '…' ? (
                <span key={`gap-${i}`} className="pager__cell pager__cell--gap" aria-hidden="true">…</span>
              ) : (
                <button key={c} type="button" className="pager__cell pager__cell--number" aria-label={t('page', { page: c })} aria-current={c === page ? 'page' : undefined} onClick={() => go(c)}>{number(c)}</button>
              ),
            )}
            <span className="pager__short">{number(page)} / {number(pages)}</span>
            <button type="button" className="pager__cell pager__next" aria-label={t('next')} disabled={page === pages} onClick={() => go(page + 1)}><Icon icon="chevron" /></button>
          </nav>
        )}
        {total > PAGE_SIZES[0] && (
          <div className="pager__size">
            <SelectMenu label={t('size')} hideLabel value={String(size)} options={PAGE_SIZES.map((n) => ({ value: String(n), label: t('perPage', { size: n }) }))} onChange={(v) => onSize(Number(v))} />
          </div>
        )}
      </div>
    </div>
  );
}
