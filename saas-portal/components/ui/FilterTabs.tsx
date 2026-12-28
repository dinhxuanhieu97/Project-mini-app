'use client';
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { centerOf, hiddenSides, stillPlaced } from '../../lib/scroll-row';
import { Icon } from './IconButton';

interface Props<T extends string> {
  /** Tên của cả hàng, cho trình đọc màn hình. */
  label: string;
  tabs: readonly { value: T; label: ReactNode }[];
  value: T | undefined;
  onChange: (value: T) => void;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

/**
 * Hàng lọc hoặc hàng thẻ, luôn một hàng. Không đủ chỗ thì vuốt ngang: mép mờ ở phía còn mục, mục đang chọn tự vào
 * khung nhìn. Máy có chuột thì phía còn mục có thêm mũi tên, vì chuột thường không cuộn ngang được.
 */
export function FilterTabs<T extends string>({ label, tabs, value, onChange, className = '', ref }: Props<T>) {
  const row = useRef<HTMLDivElement>(null);
  /** Chỗ hàng tự cuộn tới lần gần nhất. */
  const placed = useRef(0);
  const clicked = useRef(false);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = () => {
    // Rời trang: trình quan sát kích thước còn gọi một lượt khi hàng đã gỡ khỏi trang (S559).
    if (!row.current) return;
    const next = hiddenSides(row.current);
    setMore((m) => (m.left === next.left && m.right === next.right ? m : next));
  };
  const smooth = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
  // Tự tính thay vì `scrollIntoView`, để trang không bị kéo dọc theo.
  const center = (tab: HTMLElement, behavior: ScrollBehavior) => {
    const left = centerOf(row.current!, tab);
    row.current!.scrollTo({ left, behavior });
    return left;
  };
  const show = (behavior: ScrollBehavior) => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (tab) placed.current = center(tab, behavior);
  };

  useEffect(() => {
    show(clicked.current ? smooth() : 'instant');
    clicked.current = false;
    measure();
  }, [value]);

  useEffect(() => {
    const el = row.current!;
    // Xoay máy, hoặc số đếm tải xong làm mục rộng ra: căn lại, trừ khi người dùng đang xem chỗ khác trong hàng.
    const seen = new ResizeObserver(() => {
      if (row.current && stillPlaced(el, placed.current)) show('instant');
      measure();
    });
    seen.observe(el);
    for (const tab of el.children) seen.observe(tab);
    return () => seen.disconnect();
  }, [tabs.length]);

  const scroll = (direction: 1 | -1) => row.current!.scrollBy({ left: direction * row.current!.clientWidth * 0.8, behavior: smooth() });

  return (
    <div className={`filter-tabs ${className}`.trim()} ref={ref}>
      <div
        className={`tabs filter-tabs__row${more.left ? ' filter-tabs__row--left' : ''}${more.right ? ' filter-tabs__row--right' : ''}`}
        ref={row}
        role="group"
        aria-label={label}
        onScroll={measure}
      >
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={tab.value === value}
            // Trình duyệt để mục đang chọn bằng phím Tab bị cắt một phần. Bỏ qua khi bấm chuột, kẻo mục chạy khỏi con trỏ.
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && center(e.currentTarget, 'instant')}
            onClick={(e) => {
              // Bấm lại mục đang chọn thì `value` không đổi, effect ở trên không chạy.
              if (tab.value === value) placed.current = center(e.currentTarget, smooth());
              else clicked.current = true;
              onChange(tab.value);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {/* Chỉ dành cho chuột: bàn phím đi qua từng mục, hàng tự cuộn theo. Chặn mousedown để mũi tên không giữ focus rồi biến mất. */}
      {more.left && <button type="button" className="filter-tabs__arrow filter-tabs__arrow--left" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={() => scroll(-1)}><Icon icon="chevron" /></button>}
      {more.right && <button type="button" className="filter-tabs__arrow" tabIndex={-1} aria-hidden="true" onMouseDown={(e) => e.preventDefault()} onClick={() => scroll(1)}><Icon icon="chevron" /></button>}
    </div>
  );
}
