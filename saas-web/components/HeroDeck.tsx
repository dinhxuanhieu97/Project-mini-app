'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export type DeckItem = { href: string; name: string; image: string; alt: string };

const DELAY = 4000;
const SWIPE = 40;

/** Chồng điện thoại xòe quạt: mẫu đang xem ở giữa, mỗi bên hai mẫu nghiêng dần, tự đổi lần lượt. */
export function HeroDeck({ items }: { items: DeckItem[] }) {
  const [at, setAt] = useState(0);
  const [ready, setReady] = useState(false);
  const [auto, setAuto] = useState(true);
  const [held, setHeld] = useState(false);
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);
  const n = items.length;
  const go = (step: number) => setAt((i) => (i + step + n) % n);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setAuto(false);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!auto || held || !ready) return;
    const t = setTimeout(() => setAt((i) => (i + 1) % n), DELAY);
    return () => clearTimeout(t);
  }, [at, auto, held, ready, n]);

  /** Vị trí so với mẫu ở giữa, đi đường ngắn nhất: -1 bên trái, 1 bên phải. */
  const offset = (i: number) => {
    const d = (i - at + n) % n;
    return d > n / 2 ? d - n : d;
  };
  const now = items[at]!;

  return (
    <div
      className="deck"
      role="group"
      aria-roledescription="băng chuyền"
      aria-label="Mini App mẫu theo ngành"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHeld(false)}
      onFocus={(e) => e.target.matches(':focus-visible') && setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div className="deck__view">
        <div
          className="deck__stage"
          onPointerDown={(e) => {
            startX.current = e.clientX;
            swiped.current = false;
          }}
          onPointerUp={(e) => {
            const moved = startX.current === null ? 0 : e.clientX - startX.current;
            startX.current = null;
            if (Math.abs(moved) < SWIPE) return;
            swiped.current = true;
            go(moved < 0 ? 1 : -1);
          }}
          onPointerCancel={() => (startX.current = null)}
        >
          {items.map((item, i) => {
            const d = offset(i);
            const pos = d === 0 ? 'front' : !ready || Math.abs(d) > 2 ? 'back' : `${d < 0 ? 'left' : 'right'}${Math.abs(d)}`;
            return (
              <a
                key={item.href}
                href={item.href}
                className={`phone deck__card deck__card--${pos}`}
                draggable={false}
                tabIndex={d === 0 ? undefined : -1}
                aria-hidden={d === 0 ? undefined : true}
                onClick={(e) => {
                  // Vừa vuốt thì không mở trang; bấm mẫu bên cạnh thì đưa nó vào giữa.
                  if (swiped.current || d !== 0) e.preventDefault();
                  if (!swiped.current && d !== 0) go(d);
                  swiped.current = false;
                }}
              >
                {/* Chỉ tải ảnh đang thấy và ảnh sắp tới. */}
                {(d === 0 || (ready && d >= -2 && d <= 3)) && <img src={item.image} alt={item.alt} width={343} height={695} draggable={false} {...(d === 0 ? { fetchPriority: 'high' as const } : {})} />}
              </a>
            );
          })}
        </div>
        <button type="button" className="deck__arrow deck__arrow--prev" aria-label="Mẫu trước" onClick={() => go(-1)}>
          <Icon name="next" />
        </button>
        <button type="button" className="deck__arrow deck__arrow--next" aria-label="Mẫu tiếp theo" onClick={() => go(1)}>
          <Icon name="next" />
        </button>
      </div>
      <p className="deck__caption" aria-live={auto && !held ? 'off' : 'polite'}>
        <strong>{now.name}</strong>
        <a href={now.href}>Xem mẫu này</a>
      </p>
      <div className="deck__dots">
        {items.map((item, i) => (
          <button key={item.href} type="button" className="deck__dot" aria-label={`Xem mẫu ${item.name}`} aria-current={i === at ? 'true' : undefined} onClick={() => setAt(i)} />
        ))}
      </div>
    </div>
  );
}
