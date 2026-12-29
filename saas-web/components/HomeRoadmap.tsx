'use client';

import { useEffect, useRef } from 'react';
import type { Dictionary } from '../content/i18n';
import { Icon, type IconName } from './Icon';
import { withMotion, type Motion } from './motion';

const icons: IconName[] = ['user', 'palette', 'box', 'phone'];

/** Đường ngang (từ 720px) và đường dọc (điện thoại). `stops` là chỗ mũi ghim chạm đường, cùng hệ tọa độ với `path`. */
const roads = [
  {
    name: 'x', width: 1200, height: 200,
    path: 'M30 120C60 80 100 60 150 60C290 60 310 150 450 150C590 150 610 60 750 60C890 60 910 150 1050 150C1100 150 1140 130 1170 90',
    stops: [[150, 60], [450, 150], [750, 60], [1050, 150]],
    end: [1170, 90],
  },
  {
    name: 'y', width: 80, height: 560,
    path: 'M40 14C32 30 26 50 26 70C26 140 54 140 54 210C54 280 26 280 26 350C26 420 54 420 54 490C54 512 48 530 40 546',
    stops: [[26, 70], [54, 210], [26, 350], [54, 490]],
    end: [40, 546],
  },
] as const;

/** Về đích: cờ bung ra phất, cửa hàng nhảy mừng, hoa giấy bắn lên rồi rơi. */
function celebrate({ gsap }: Motion, road: HTMLElement) {
  const party = road.querySelector<HTMLElement>('.home-road__party')!;
  const papers = Array.from({ length: innerWidth < 720 ? 28 : 48 }, (_, i) => {
    const paper = document.createElement('i');
    paper.dataset.tone = String(i % 4);
    return paper;
  });
  party.replaceChildren(...papers);
  const line = gsap.timeline({ onComplete: () => party.replaceChildren() });
  line.fromTo(road.querySelector('.home-road__flag'), { scaleX: 0.2, skewY: -10 }, { scaleX: 1, skewY: 0, duration: 1.2, ease: 'elastic.out(1, 0.35)' }, 0);
  line.fromTo(road.querySelector('.home-road__cart svg'), { y: 0, scale: 1 }, { y: -5, scale: 1.25, duration: 0.18, repeat: 5, yoyo: true, ease: 'power1.out' }, 0);
  for (const paper of papers) {
    // Bay về phía còn chỗ: đường ngang kết thúc sát mép phải, đường dọc nằm sát mép trái.
    const side = road.matches('.home-road--x') ? gsap.utils.random(-300, 70) : gsap.utils.random(-40, 250);
    const time = gsap.utils.random(1.5, 2.4);
    line.set(paper, { x: 0, y: 0, opacity: 1, scale: gsap.utils.random(0.7, 1.3) }, 0);
    line.to(paper, { x: side, duration: time, ease: 'power2.out' }, 0);
    line.to(paper, { rotation: gsap.utils.random(-540, 540), rotationX: gsap.utils.random(-720, 720), duration: time, ease: 'none' }, 0);
    line.to(paper, { y: gsap.utils.random(-170, -60), duration: time * 0.35, ease: 'power2.out' }, 0);
    line.to(paper, { y: gsap.utils.random(60, 170), duration: time * 0.65, ease: 'power1.in' }, time * 0.35);
    line.to(paper, { opacity: 0, duration: 0.35 }, time - 0.35);
  }
}

/** Lộ trình bốn bước: con đường tô màu theo cuộn, cửa hàng chạy tới đâu ghim bước đó sáng lên. */
export function HomeRoadmap({ text }: { text: Dictionary['roadmap'] }) {
  const root = useRef<HTMLDivElement>(null);

  // Không có JS hoặc bật giảm chuyển động: đường tô đủ, bốn ghim đều sáng, không có cửa hàng chạy.
  useEffect(() => {
    const el = root.current!;
    const stops = roads.map(({ name, width, height }, index) => {
      const road = el.querySelectorAll<HTMLElement>('.home-road')[index]!;
      const done = road.querySelector<SVGPathElement>('.home-road__done')!;
      const cart = road.querySelector<HTMLElement>('.home-road__cart')!;
      const pins = [...road.querySelectorAll<HTMLElement>('.home-road__pin')];
      return withMotion((motion, later) => {
        const { gsap } = motion;
        const run = { at: 0 };
        let cheered = false;
        function draw() {
          const point = done.getPointAtLength(done.getTotalLength() * run.at);
          done.style.strokeDashoffset = String(1 - run.at);
          cart.style.transform = `translate(${(point.x / width) * road.offsetWidth}px, ${(point.y / height) * road.offsetHeight}px)`;
          const passed = name === 'x' ? point.x / width : point.y / height;
          // Chạm đích thì ăn mừng một lần; cuộn ngược lên rồi xuống lại thì ăn mừng lần nữa.
          if (run.at > 0.985 && !cheered) {
            cheered = true;
            later(() => celebrate(motion, road));
          } else if (run.at < 0.9) cheered = false;
          pins.forEach((pin, i) => pin.toggleAttribute('data-wait', passed < (i + 0.5) / pins.length - 0.005));
        }
        el.dataset.run = '';
        // Đường ngang chạy khi khu này đi từ cuối màn lên giữa màn; đường dọc bám mốc 65% chiều cao màn.
        gsap.to(run, { at: 1, ease: 'none', onUpdate: draw, scrollTrigger: {
          trigger: road,
          ...(name === 'x' ? { start: 'center 88%', end: 'center 43%' } : { start: 'top 65%', end: 'bottom 65%' }),
          scrub: 0.8,
          onRefresh: draw,
        } });
        draw();
        return () => {
          delete el.dataset.run;
          done.removeAttribute('style');
          for (const pin of pins) delete pin.dataset.wait;
          road.querySelector('.home-road__party')!.replaceChildren();
        };
      }, `(prefers-reduced-motion: no-preference) and (${name === 'x' ? 'min-width: 720px' : 'max-width: 719.98px'})`);
    });
    return () => stops.forEach((stop) => stop());
  }, []);

  return (
    <section className="section home-roadmap" aria-labelledby="road-title">
      <div className="wrap">
        <h2 id="road-title" className="home-center" data-fade>{text.title}</h2>
        <div className="home-roadmap__map" ref={root}>
          {roads.map(({ name, width, height, path, stops, end }) => (
            <div key={name} className={`home-road home-road--${name}`} aria-hidden="true">
              <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" fill="none" strokeLinecap="round">
                <path className="home-road__base" d={path} />
                <path className="home-road__done" d={path} pathLength={1} />
                <path className="home-road__dash" d={path} />
              </svg>
              {stops.map(([x, y], i) => (
                <span key={x + y} className="home-road__pin" style={{ left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%` }}>
                  <Icon name={icons[i]!} size={22} />
                </span>
              ))}
              <span className="home-road__goal" style={{ left: `${(end[0] / width) * 100}%`, top: `${(end[1] / height) * 100}%` }}>
                <span className="home-road__party" />
                <svg viewBox="0 0 44 64" width="44" height="64">
                  <path d="M4 2v60" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                  <g className="home-road__flag">
                    <path d="M6 5h34v24H6z" fill="#fff" stroke="currentColor" strokeWidth="2" />
                    <path d="M6 5h8.5v8H6zM23 5h8.5v8H23zM14.5 13H23v8h-8.5zM31.5 13H40v8h-8.5zM6 21h8.5v8H6zM23 21h8.5v8H23z" fill="currentColor" />
                  </g>
                </svg>
              </span>
              <span className="home-road__cart"><Icon name="store" size={20} /></span>
            </div>
          ))}
          {/* role: Safari bỏ nghĩa danh sách khi ẩn dấu đầu dòng. */}
          <ol role="list">
            {text.steps.map((step, i) => (
              <li key={step.title} data-fade>
                <span className="home-roadmap__no" aria-hidden="true">0{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
