'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslations } from 'use-intl';
import { monthDays, order, presets, shiftDay, shiftMonth, type Range } from '../../lib/calendar';
import { todayVn } from '../../lib/i18n/format';
import { useFormat } from '../../lib/i18n/provider';
import { Button } from './Controls';
import { Icon } from './Icon';
import { usePopover } from './MenuButton';

const KEYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** Một ô cho cả khoảng ngày. Gửi theo biểu mẫu bằng hai ô ẩn `from` và `to`, hoặc báo ngay qua `onPick`; ngày sau hôm nay không chọn được. */
export function DateRange({ label, from, to, onPick }: { label: string; onPick?: (next: Range) => void } & Range) {
  const t = useTranslations('calendar');
  const { day, month: monthName, weekday, longDay } = useFormat();
  const id = useId();
  const { open, setOpen, root, trigger, close } = usePopover();
  const grid = useRef<HTMLDivElement>(null);
  const today = todayVn();
  const [value, setValue] = useState<Range>({ from, to });
  // Xóa bộ lọc hay bấm lùi: ô nhận lại giá trị từ địa chỉ trang.
  useEffect(() => setValue({ from, to }), [from, to]);
  const [start, setStart] = useState('');
  const [hover, setHover] = useState('');
  const [cursor, setCursor] = useState(today);
  const month = cursor.slice(0, 7);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [cursor]);
  useEffect(() => {
    if (open) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [open]);

  const go = (next: string) => setCursor(next > today ? today : next);
  const goMonth = (n: number) => go(shiftMonth(month, n) + '-01');
  function toggle() {
    setStart('');
    setHover('');
    go(value.to || value.from || today);
    setOpen(!open);
  }
  function apply(next: Range) {
    setValue(next);
    onPick?.(next);
    setStart('');
    close();
  }
  function pick(d: string) {
    setCursor(d);
    if (start) apply(order(start, d));
    else {
      setStart(d);
      setHover(d);
    }
  }
  function onKey(e: KeyboardEvent) {
    const step = KEYS[e.key];
    if (step) go(shiftDay(cursor, step));
    else if (e.key === 'PageUp') goMonth(-1);
    else if (e.key === 'PageDown') goMonth(1);
    else return;
    e.preventDefault();
    moved.current = true;
  }
  const shown = start ? order(start, hover || start) : value;
  const text = value.from || value.to ? `${value.from ? day(value.from) : '…'} – ${value.to ? day(value.to) : '…'}` : '';
  const quick = presets(today);
  return (
    <div className="grid min-w-0 gap-1.5">
      <span id={id} className="font-medium">
        {label}
      </span>
      <input type="hidden" name="from" value={value.from} />
      <input type="hidden" name="to" value={value.to} />
      <div ref={root} className="relative">
        <button
          type="button"
          ref={trigger}
          id={id + 'b'}
          aria-labelledby={id + ' ' + id + 'b'}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-ink/34 bg-surface px-3 text-left text-base"
          onClick={toggle}
        >
          <span className={'truncate ' + (text ? 'tabular-nums' : 'text-muted')}>{text || t('placeholder')}</span>
          <Icon name="calendar" />
        </button>
        {open && (
          <div
            role="dialog"
            aria-label={label}
            className="absolute top-full left-0 z-30 mt-2 grid w-full gap-3 rounded-card border border-line bg-surface p-2 shadow-lg sm:p-3"
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.preventDefault();
              close();
            }}
          >
            <div className="flex flex-wrap gap-1">
              {(Object.keys(quick) as (keyof typeof quick)[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={!start && value.from === quick[k].from && value.to === quick[k].to}
                  className="min-h-11 rounded-control border border-line px-2.5 font-medium hover:bg-canvas aria-pressed:bg-primary-soft aria-pressed:text-primary"
                  onClick={() => apply(quick[k])}
                >
                  {t(k)}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <Button tone="quiet" aria-label={t('previous')} onClick={() => goMonth(-1)}>
                <Icon name="back" />
              </Button>
              <strong aria-live="polite" className="first-letter:uppercase">
                {monthName(month)}
              </strong>
              <Button tone="quiet" aria-label={t('next')} disabled={month >= today.slice(0, 7)} onClick={() => goMonth(1)}>
                <span className="rotate-180">
                  <Icon name="back" />
                </span>
              </Button>
            </div>
            <div ref={grid} className="grid grid-cols-7 gap-y-1 text-center tabular-nums" onKeyDown={onKey}>
              {monthDays(month)
                .slice(0, 7)
                .map((d) => (
                  <span key={d} aria-hidden="true" className="text-xs font-medium text-muted">
                    {weekday(d)}
                  </span>
                ))}
              {monthDays(month).map((d) => {
                const edge = d === shown.from || d === shown.to;
                const inside = shown.from && shown.to && d > shown.from && d < shown.to;
                return (
                  <button
                    key={d}
                    type="button"
                    tabIndex={d === cursor ? 0 : -1}
                    disabled={d > today}
                    aria-label={longDay(d)}
                    aria-pressed={edge || !!inside}
                    aria-current={d === today ? 'date' : undefined}
                    className={
                      'min-h-10 ' +
                      (edge
                        ? 'rounded-control bg-primary font-semibold text-surface'
                        : inside
                          ? 'bg-primary-soft'
                          : 'rounded-control enabled:hover:bg-canvas') +
                      (d === today ? ' font-bold underline underline-offset-4' : '') +
                      (!edge && d.slice(0, 7) !== month ? ' text-muted' : '')
                    }
                    onPointerEnter={() => start && setHover(d)}
                    onFocus={() => start && setHover(d)}
                    onClick={() => pick(d)}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
              <span role="status" className="text-muted">
                {start ? t('pickEnd') : t('pickStart')}
              </span>
              {(value.from || value.to) && (
                <Button tone="quiet" onClick={() => apply({ from: '', to: '' })}>
                  {t('clear')}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
