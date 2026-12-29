'use client';

import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { wideShot } from '../content/shot-url';
import { INTRO, journeyAt, journeyLength, panelAt, textAt } from '../content/workspace-motion';
import { withMotion } from './motion';
import { stepScroll } from './stepScroll';

/** Trùng điều kiện với khối ghim trong home.css. Không khớp thì các mục xếp dọc, đọc như trang thường. */
const pinned = '(scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-height: 560px)';

/** Vị trí cuộn của trang khi mục thứ `i` đã vào chỗ. */
function stopOf(el: HTMLElement, i: number, count: number) {
  const box = el.getBoundingClientRect();
  return Math.round(scrollY + box.top + (box.height - innerHeight) * (i + 0.3 + INTRO) / journeyLength(count));
}

export function HomeWorkspace({ locale, text }: { locale: Locale; text: Dictionary['workspace'] }) {
  const workspace = text.items;
  const section = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    const el = section.current!;
    const intro = el.querySelector<HTMLElement>('.home-journey__intro')!;
    const texts = [...el.querySelectorAll<HTMLElement>('.home-journey__text')];
    const panels = [...el.querySelectorAll<HTMLElement>('.home-window')];
    const line = el.querySelector<HTMLElement>('.home-journey__line')!;
    const run = { progress: 0 };
    function draw() {
      const at = journeyAt(run.progress, workspace.length);
      Object.assign(intro.style, textAt(at + INTRO, -1, workspace.length));
      texts.forEach((item, i) => Object.assign(item.style, textAt(at, i, workspace.length)));
      panels.forEach((item, i) => Object.assign(item.style, panelAt(at, i)));
      line.style.transform = `scaleY(${Math.min(1, Math.max(0, (at + 0.2) / workspace.length))})`;
      setCurrent(Math.min(workspace.length - 1, Math.floor(at + 0.2)));
    }
    if (matchMedia(pinned).matches) draw();
    // Không có GSAP thì vẫn phải xem được từng mục: bám thẳng theo mốc cuộn.
    const follow = () => {
      const box = el.getBoundingClientRect();
      run.progress = -box.top / (box.height - innerHeight);
      if (matchMedia(pinned).matches) draw();
    };
    // `scrub` làm mượt từng nấc chuột: ảnh trôi tiếp một nhịp rồi mới dừng.
    const stop = withMotion((motion) => {
      const { gsap } = motion;
      gsap.fromTo(run, { progress: 0 }, { progress: 1, ease: 'none', onUpdate: draw, scrollTrigger: { trigger: el, start: 'top top', end: 'bottom bottom', scrub: 0.2 } });
      draw();
      // Mốc đầu là tiêu đề khu, rồi tới từng mục.
      const free = stepScroll(motion, el, () => [scrollY + el.getBoundingClientRect().top, ...workspace.map((_, i) => stopOf(el, i, workspace.length))]);
      return () => {
        free();
        for (const item of [intro, line, ...texts, ...panels]) item.removeAttribute('style');
      };
    }, pinned, () => {
      follow();
      addEventListener('scroll', follow, { passive: true });
    });
    return () => {
      stop();
      removeEventListener('scroll', follow);
    };
  }, [workspace]);

  function jump(i: number) {
    window.scrollTo({ top: stopOf(section.current!, i, workspace.length) });
  }

  return (
    <section className="home-dark home-journey" id="tinh-nang" aria-labelledby="work-title" ref={section} style={{ '--steps': workspace.length } as React.CSSProperties}>
      <div className="home-journey__pin">
        <div className="home-journey__grid" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
        <div className="wrap home-journey__row">
          <div className="home-journey__intro">
            <h2 id="work-title">{text.title}</h2>
            <p className="lead">{text.body}</p>
          </div>
          {workspace.map((item, i) => (
            <div key={item.shot} className="home-journey__step">
              <div className="home-journey__text">
                <span className="home-journey__no" aria-hidden="true">0{i + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
              <div className="home-window">
                <div className="home-window__bar">{item.title}</div>
                <img src={wideShot(item.shot, locale)} alt={item.alt} width={1280} height={800} loading="lazy" />
              </div>
            </div>
          ))}
          <nav className="home-journey__nav" aria-label={text.label}>
            <i className="home-journey__line" aria-hidden="true" />
            {workspace.map((item, i) => (
              <button key={item.shot} type="button" aria-current={i === current ? 'step' : undefined} onClick={() => jump(i)}>
                <span aria-hidden="true">0{i + 1}</span> {item.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </section>
  );
}
