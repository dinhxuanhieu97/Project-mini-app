'use client';
import { useEffect, useRef } from 'react';
import './confetti.css';

const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Tung hoa giấy một lần từ chính giữa khung chứa, rồi tự dọn. Trang trí, không nhận chạm; tắt khi máy bật giảm chuyển động. */
export function Confetti({ pieces = 56 }: { pieces?: number }) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = root.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < pieces; i++) {
      const paper = document.createElement('i');
      paper.dataset.tone = String(i % 5);
      el.append(paper);
      const duration = between(1700, 2900);
      const side = between(-1, 1) * Math.min(340, innerWidth * 0.46);
      paper.animate({ translate: ['0 0', `${side}px 0`] }, { duration, easing: 'cubic-bezier(.15, .75, .35, 1)', fill: 'both' });
      paper.animate({ rotate: ['0deg', `${between(-900, 900)}deg`] }, { duration, fill: 'both' });
      paper.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration, fill: 'both' });
      paper
        .animate(
          [
            { transform: 'none', easing: 'ease-out' },
            { transform: `translateY(${between(-210, -70)}px)`, offset: 0.28, easing: 'ease-in' },
            { transform: `translateY(${between(160, 420)}px)` },
          ],
          { duration, fill: 'both' },
        )
        .finished.catch(() => undefined)
        .then(() => paper.remove());
    }
    return () => el.replaceChildren();
  }, [pieces]);
  return <span ref={root} className="confetti" aria-hidden="true" />;
}
