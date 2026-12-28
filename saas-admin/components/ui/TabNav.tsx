'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

export type Tab = { key: string; href: string; label: string };

/** Hàng tab luôn một hàng. Màn hẹp thì vuốt ngang: mép mờ ở phía còn tab, tab đang mở tự vào khung nhìn. */
export function TabNav({ label, tabs, current }: { label: string; tabs: Tab[]; current: string }) {
  const box = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const el = box.current!;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  };
  useEffect(() => {
    const el = box.current!;
    // Tự tính thay vì scrollIntoView, để trang không bị kéo dọc theo.
    const show = () => {
      const tab = el.querySelector<HTMLElement>('[aria-current]');
      if (tab) el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
      measure();
    };
    show();
    const seen = new ResizeObserver(show);
    seen.observe(el);
    return () => seen.disconnect();
  }, [current, tabs.length]);
  const mask = `linear-gradient(to right, ${more.left ? 'transparent, black 32px' : 'black'}, ${more.right ? 'black calc(100% - 32px), transparent' : 'black'})`;
  return (
    <nav
      ref={box}
      aria-label={label}
      onScroll={measure}
      style={more.left || more.right ? { maskImage: mask } : undefined}
      className="relative flex min-w-0 gap-2 overflow-x-auto py-1"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          scroll={false}
          aria-current={tab.key === current ? 'page' : undefined}
          className={
            'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-control px-3 font-semibold sm:px-4 ' +
            (tab.key === current ? 'bg-primary text-surface' : 'bg-surface hover:bg-primary-soft')
          }
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
