'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/** Hiện sau khi cuộn quá một màn. Cuộn mượt hay nhảy thẳng do `scroll-behavior` của trang quyết định. */
export function BackToTop({ label }: { label: string }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > window.innerHeight);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  function up() {
    window.scrollTo({ top: 0 });
    // Nút sắp ẩn: đưa tiêu điểm về đầu trang để người dùng bàn phím đi tiếp từ đó.
    document.querySelector<HTMLElement>('.top .brand')?.focus({ preventScroll: true });
  }

  return (
    <button type="button" className="to-top" data-shown={shown || undefined} aria-label={label} onClick={up}>
      <Icon name="up" size={22} />
    </button>
  );
}
