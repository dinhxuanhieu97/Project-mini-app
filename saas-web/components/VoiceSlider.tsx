'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Voice } from '../content/home';
import type { Dictionary } from '../content/i18n';
import { shotUrl } from '../content/shot-url';
import { Icon } from './Icon';

const EVERY = 5000;

/** Quãng cuộn của một thẻ, gồm cả khe. Giữ phần lẻ: làm tròn thì chỗ nối vòng giật vài px. */
function stride(el: HTMLElement) {
  const [a, b] = el.children as unknown as HTMLElement[];
  return b ? b.getBoundingClientRect().left - a!.getBoundingClientRect().left : el.clientWidth;
}

/**
 * Slide ngang vô tận: tự chạy, kéo bằng chuột, vuốt, phím mũi tên khi đang chọn dải thẻ, hoặc bấm nút.
 * Dải thẻ có ba bộ giống nhau, người xem luôn ở bộ giữa: dừng ở bộ hai bên thì dời đúng một bộ, mắt không nhận ra.
 * Ít lời quá, một màn đã hiện đủ, thì để yên một bộ.
 */
export function VoiceSlider({ entries, text }: { entries: Voice[]; text: Dictionary['feedback']['slider'] }) {
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  /** Thẻ đang đứng đầu hoặc sắp tới, tính trên cả ba bộ. */
  const goal = useRef(0);
  const [loop, setLoop] = useState(false);
  const [at, setAt] = useState(0);
  const count = entries.length;

  useLayoutEffect(() => {
    const el = track.current!;
    goal.current = loop ? count : 0;
    const place = () => {
      setLoop(count * stride(el) > el.clientWidth);
      el.scrollTo({ left: goal.current * stride(el), behavior: 'instant' });
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(el);
    return () => resize.disconnect();
  }, [loop, count]);

  const go = (by: number) => {
    const el = track.current!;
    let to = goal.current + by;
    const shift = to < 1 ? count : to > count * 2 ? -count : 0;
    if (shift) {
      el.scrollTo({ left: el.scrollLeft + shift * stride(el), behavior: 'instant' });
      to += shift;
    }
    goal.current = to;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: to * stride(el), behavior: calm ? 'instant' : 'smooth' });
  };

  useEffect(() => {
    if (!loop) return;
    const area = box.current!;
    const el = track.current!;
    let seen = false;
    let held = false;
    let quietUntil = 0;
    let timer = 0;
    let drag: { x: number; left: number; speed: number; time: number } | null = null;

    // Cuộn đã đứng yên: ghi lại vị trí, đang ở bộ hai bên thì về bộ giữa.
    const settle = () => {
      if (held || drag) return;
      const index = Math.round(el.scrollLeft / stride(el));
      goal.current = (index % count) + count;
      if (goal.current !== index) el.scrollTo({ left: el.scrollLeft + (goal.current - index) * stride(el), behavior: 'instant' });
      delete el.dataset.drag;
    };
    const onScroll = () => {
      setAt(Math.round(el.scrollLeft / stride(el)) % count);
      clearTimeout(timer);
      timer = window.setTimeout(settle, 140);
    };
    const touched = () => { quietUntil = Date.now() + EVERY * 2; };
    const hold = () => { held = true; };
    const release = () => {
      held = false;
      onScroll();
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag = { x: event.clientX, left: el.scrollLeft, speed: 0, time: event.timeStamp };
      el.dataset.drag = '';
      el.scrollTo({ left: drag.left, behavior: 'instant' }); // giữ lại nếu đang trượt dở
      el.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      const by = event.clientX - drag.x;
      drag.speed = by / Math.max(1, event.timeStamp - drag.time);
      const set = count * stride(el);
      let left = drag.left - by;
      if (left < 0) left += set;
      else if (left > set * 2) left -= set;
      drag = { ...drag, x: event.clientX, left, time: event.timeStamp };
      el.scrollTo({ left, behavior: 'instant' });
    };
    const onUp = (event: PointerEvent) => {
      if (!drag) return;
      const { left, speed, time } = drag;
      drag = null;
      // Hất tay thì đi thêm theo đà, tối đa một thẻ; dừng tay rồi mới nhả thì về thẻ gần nhất.
      const push = event.timeStamp - time > 80 ? 0 : Math.max(-0.9, Math.min(0.9, -speed * 0.7));
      goal.current = Math.round(left / stride(el) + push);
      go(0);
      onScroll();
    };

    const watch = new IntersectionObserver(([entry]) => { seen = entry!.isIntersecting; }, { threshold: 0.5 });
    watch.observe(el);
    const off = new AbortController();
    const on = { signal: off.signal };
    area.addEventListener('pointerdown', touched, on);
    el.addEventListener('wheel', touched, { ...on, passive: true });
    el.addEventListener('scroll', onScroll, { ...on, passive: true });
    el.addEventListener('touchstart', hold, { ...on, passive: true });
    el.addEventListener('touchend', release, on);
    el.addEventListener('touchcancel', release, on);
    el.addEventListener('pointerdown', onDown, on);
    el.addEventListener('pointermove', onMove, on);
    el.addEventListener('pointerup', onUp, on);
    el.addEventListener('pointercancel', onUp, on);

    // Tự chạy khi khu này đang trong màn. Người xem rê chuột, chọn bằng phím hoặc vừa chạm thì nhường họ.
    const auto = setInterval(() => {
      const busy = drag || held || area.querySelector(':focus-visible') || (matchMedia('(hover: hover)').matches && area.matches(':hover'));
      if (!seen || busy || document.hidden || Date.now() < quietUntil || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      go(1);
    }, EVERY);
    return () => {
      clearInterval(auto);
      clearTimeout(timer);
      watch.disconnect();
      off.abort();
    };
  }, [loop, count]);

  return (
    <div data-fade ref={box}>
      <div className="home-voices__track" ref={track} role="group" aria-label={text.group} tabIndex={0} data-loop={loop || undefined}>
        {(loop ? [0, 1, 2] : [1]).map((set) => entries.map(({ quote, name, shop, photo }, i) => (
          <figure key={`${set}-${name}`} aria-hidden={set !== 1 || undefined} data-tone={i % 3 === 1 || undefined}>
            <span className="home-voices__quote" aria-hidden="true">“</span>
            <blockquote>{quote}</blockquote>
            <figcaption>
              <img src={photo.startsWith('https:') ? photo : shotUrl(photo)} alt="" width={56} height={56} loading="lazy" draggable={false} />
              <div><strong>{name}</strong>{shop}</div>
            </figcaption>
          </figure>
        )))}
      </div>
      {loop && (
        <div className="home-voices__nav">
          <button type="button" aria-label={text.prev} onClick={() => go(-1)}><Icon name="next" size={22} /></button>
          <div className="home-voices__dots" aria-hidden="true">
            {entries.map(({ name }, i) => <i key={name} data-on={i === at ? '' : undefined} />)}
          </div>
          <button type="button" aria-label={text.next} onClick={() => go(1)}><Icon name="next" size={22} /></button>
        </div>
      )}
    </div>
  );
}
