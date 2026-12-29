'use client';
import { PhoneMockup } from '@saas/ui';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useTranslations } from 'use-intl';
import { deckOffset, swipeStep } from '../lib/deck';
import { templateUrl, type Slide } from '../lib/home';
import { Icon } from './Icon';
import { shots } from './shots';

type Item = { slug: Slide; name: string };

export function HeroDeck({ items }: { items: Item[] }) {
  const t = useTranslations('home.deck');
  const [at, setAt] = useState(0);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [motion, setMotion] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [dragging, setDragging] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: number } | null>(null);
  const moved = useRef(false);
  const count = items.length;
  const current = items[at]!;
  const auto = motion && visible && !hover && !focus && !dragging;

  function go(step: number) {
    const next = (at + step + count) % count;
    // Không để bàn phím ở máy vừa lùi ra sau.
    if (stage.current?.contains(document.activeElement)) {
      stage.current.querySelectorAll('a')[next]?.focus({ preventScroll: true });
    }
    setAt(next);
  }

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMotion(!reduced.matches && !document.hidden);
    update();
    reduced.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!!entry?.isIntersecting);
      if (entry?.isIntersecting) setReady(true);
    });
    observer.observe(stage.current!);
    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (!auto) return;
    const timer = window.setTimeout(() => setAt((i) => (i + 1) % count), 4000);
    return () => window.clearTimeout(timer);
  }, [at, auto, count]);

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    // Giữ sự kiện trên đúng máy để một lần chạm vẫn mở được liên kết.
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, start: e.clientX };
    moved.current = false;
    setDragging(true);
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    const dx = e.clientX - drag.current.start;
    if (Math.abs(dx) > 6) moved.current = true;
    // Trượt có giới hạn, để dàn máy không đè lên tiêu đề bên cạnh.
    e.currentTarget.style.setProperty('--lp-drag', `${Math.max(-56, Math.min(56, dx / 2))}px`);
  }

  function finish(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return;
    const step = swipeStep(e.clientX - drag.current.start);
    drag.current = null;
    setDragging(false);
    e.currentTarget.style.removeProperty('--lp-drag');
    if (step && e.type === 'pointerup') {
      moved.current = true;
      go(step);
    }
  }

  return (
    <div
      className="lp-deck" role="group" aria-label={t('label')} aria-roledescription={t('role')}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        const step = e.key === 'ArrowLeft' ? -1 : 1;
        const dots = (e.target as Element).closest('.lp-dots');
        dots?.querySelectorAll('button')[(at + step + count) % count]?.focus();
        go(step);
      }}
      onFocus={() => setFocus(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false); }}
    >
      <div className="lp-deck__view">
        <div
          ref={stage} className="lp-stage" data-dragging={dragging || undefined}
          onPointerDown={start} onPointerMove={move} onPointerUp={finish}
          onPointerCancel={finish} onLostPointerCapture={finish}
        >
          {items.map(({ slug, name }, i) => {
            const d = deckOffset(i, at, count);
            const shown = d === 0 || (ready && Math.abs(d) <= 2);
            const shot = shots[slug];
            return (
              <a
                key={slug} href={templateUrl(slug)} className="lp-phone" data-offset={shown ? d : undefined}
                draggable={false} tabIndex={d === 0 ? undefined : -1} aria-hidden={d !== 0 || undefined}
                onClick={(e) => {
                  if (moved.current && e.detail > 0) return e.preventDefault();
                  if (d !== 0) {
                    e.preventDefault();
                    setAt(i);
                  }
                }}
              >
                {(shown || (ready && d === 3)) && (
                  <PhoneMockup>
                    <img src={shot.src} alt={name} width={shot.width} height={shot.height} draggable={false} fetchPriority={d === 0 ? 'high' : 'low'} />
                  </PhoneMockup>
                )}
              </a>
            );
          })}
        </div>
        {([-1, 1] as const).map((step) => (
          <button type="button" key={step} className="lp-arrow" aria-label={t(step < 0 ? 'previous' : 'next')} onClick={() => go(step)}>
            <Icon name="next" />
          </button>
        ))}
      </div>
      <p className="lp-caption" aria-live={auto ? 'off' : 'polite'}>
        <strong>{current.name}</strong>
        <a href={templateUrl(current.slug)}>{t('view')}</a>
      </p>
      <div className="lp-dots">
        {items.map(({ slug, name }, i) => (
          <button type="button" key={slug} aria-label={t('select', { name })} aria-current={i === at || undefined} onClick={() => setAt(i)} />
        ))}
      </div>
    </div>
  );
}
