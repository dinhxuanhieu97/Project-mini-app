'use client';
import { useEffect, useRef } from 'react';
import { Icon, type IconName } from './Icon';

const icons: IconName[] = ['user', 'palette', 'box', 'phone'];
const WIDE = '(min-width: 720px)';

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

const between = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** Về đích: cờ bung ra phất, cửa hàng nhảy mừng, hoa giấy bắn lên rồi rơi. */
function celebrate(road: HTMLElement, wide: boolean) {
  road.querySelector('.lp-road__flag')!.animate(
    { transform: ['scaleX(.2) skewY(-10deg)', 'scaleX(1.15) skewY(3deg)', 'scaleX(.92) skewY(-1deg)', 'scaleX(1.03)', 'none'] },
    { duration: 1100, easing: 'ease-out' },
  );
  road.querySelector('.lp-road__shop svg')!.animate(
    { transform: ['none', 'translateY(-5px) scale(1.25)', 'none'] },
    { duration: 360, iterations: 3 },
  );
  const party = road.querySelector<HTMLElement>('.lp-road__party')!;
  for (let i = 0; i < (wide ? 48 : 28); i++) {
    const paper = document.createElement('i');
    paper.dataset.tone = String(i % 4);
    party.append(paper);
    const duration = between(1500, 2400);
    // Bay về phía còn chỗ: đường ngang kết thúc sát mép phải, đường dọc nằm sát mép trái.
    const side = wide ? between(-300, 70) : between(-40, 250);
    paper.animate({ translate: ['0 0', `${side}px 0`] }, { duration, easing: 'cubic-bezier(.2, .7, .4, 1)' });
    paper.animate({ rotate: ['0deg', `${between(-540, 540)}deg`] }, { duration });
    paper.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration });
    paper.animate(
      [
        { transform: 'none', easing: 'ease-out' },
        { transform: `translateY(${between(-170, -60)}px)`, offset: 0.35, easing: 'ease-in' },
        { transform: `translateY(${between(60, 170)}px)` },
      ],
      { duration },
    ).finished.catch(() => undefined).then(() => paper.remove());
  }
}

/** Lộ trình bốn bước: con đường tô màu theo cuộn, cửa hàng chạy tới đâu ghim bước đó sáng lên. */
export function Roadmap({ title, steps }: { title: string; steps: { title: string; body: string }[] }) {
  const root = useRef<HTMLDivElement>(null);

  // Không có JS hoặc bật giảm chuyển động: đường tô đủ, bốn ghim đều sáng, không có cửa hàng chạy.
  useEffect(() => {
    const el = root.current!;
    const wide = matchMedia(WIDE);
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let stop = () => {};

    function start() {
      stop();
      stop = () => {};
      if (still.matches) return;
      const index = wide.matches ? 0 : 1;
      const { width, height } = roads[index];
      const road = el.querySelectorAll<HTMLElement>('.lp-road')[index]!;
      const done = road.querySelector<SVGPathElement>('.lp-road__done')!;
      const shop = road.querySelector<HTMLElement>('.lp-road__shop')!;
      const pins = [...road.querySelectorAll<HTMLElement>('.lp-road__pin')];
      const length = done.getTotalLength();
      let frame = 0;
      let at = 0;
      let cheered = false;

      function target() {
        const { top, height: tall } = road.getBoundingClientRect();
        // Đường ngang chạy khi khu này đi từ cuối màn lên giữa màn; đường dọc bám mốc 65% chiều cao màn.
        return clamp(wide.matches ? (0.88 - (top + tall / 2) / innerHeight) / 0.45 : (0.65 * innerHeight - top) / tall);
      }
      function draw() {
        const point = done.getPointAtLength(length * at);
        done.style.strokeDashoffset = String(1 - at);
        shop.style.transform = `translate(${(point.x / width) * road.offsetWidth}px, ${(point.y / height) * road.offsetHeight}px)`;
        const passed = wide.matches ? point.x / width : point.y / height;
        pins.forEach((pin, i) => pin.toggleAttribute('data-wait', passed < (i + 0.5) / pins.length - 0.005));
        // Chạm đích thì ăn mừng một lần; cuộn ngược lên rồi xuống lại thì ăn mừng lần nữa.
        if (at > 0.985 && !cheered) {
          cheered = true;
          celebrate(road, wide.matches);
        } else if (at < 0.9) cheered = false;
      }
      // Đuổi theo vị trí cuộn cho mềm, tới nơi thì nghỉ.
      function step() {
        const gap = target() - at;
        at = Math.abs(gap) < 0.002 ? at + gap : at + gap * 0.12;
        draw();
        frame = gap && Math.abs(gap) >= 0.002 ? requestAnimationFrame(step) : 0;
      }
      const wake = () => { frame ||= requestAnimationFrame(step); };

      // Tải lại trang khi đã cuộn qua khu này thì không ăn mừng ngoài màn hình.
      at = target();
      cheered = at > 0.9;
      el.dataset.run = '';
      draw();
      addEventListener('scroll', wake, { passive: true });
      addEventListener('resize', wake);
      stop = () => {
        cancelAnimationFrame(frame);
        removeEventListener('scroll', wake);
        removeEventListener('resize', wake);
        delete el.dataset.run;
        done.style.strokeDashoffset = '';
        for (const pin of pins) pin.removeAttribute('data-wait');
        road.querySelector('.lp-road__party')!.replaceChildren();
        // Dừng cả cờ và cửa hàng nếu bật giảm chuyển động lúc vừa về đích.
        for (const animation of road.getAnimations({ subtree: true })) animation.cancel();
      };
    }

    start();
    wide.addEventListener('change', start);
    still.addEventListener('change', start);
    return () => {
      wide.removeEventListener('change', start);
      still.removeEventListener('change', start);
      stop();
    };
  }, []);

  return (
    <section className="lp-section lp-band lp-roadmap" aria-labelledby="road-title">
      <div className="lp-wrap">
        <h2 id="road-title">{title}</h2>
        <div className="lp-roadmap__map" ref={root}>
          {roads.map(({ name, width, height, path, stops, end }) => (
            <div key={name} className={`lp-road lp-road--${name}`} aria-hidden="true">
              <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" fill="none" strokeLinecap="round">
                <path className="lp-road__base" d={path} />
                <path className="lp-road__done" d={path} pathLength={1} />
                <path className="lp-road__dash" d={path} />
              </svg>
              {stops.map(([x, y], i) => (
                <span key={x + y} className="lp-road__pin" style={{ left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%` }}>
                  <Icon name={icons[i]!} size={22} />
                </span>
              ))}
              <span className="lp-road__goal" style={{ left: `${(end[0] / width) * 100}%`, top: `${(end[1] / height) * 100}%` }}>
                <span className="lp-road__party" />
                <svg viewBox="0 0 44 64" width="44" height="64">
                  <path d="M4 2v60" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                  <g className="lp-road__flag">
                    <path d="M6 5h34v24H6z" fill="#fff" stroke="currentColor" strokeWidth="2" />
                    <path d="M6 5h8.5v8H6zM23 5h8.5v8H23zM14.5 13H23v8h-8.5zM31.5 13H40v8h-8.5zM6 21h8.5v8H6zM23 21h8.5v8H23z" fill="currentColor" />
                  </g>
                </svg>
              </span>
              <span className="lp-road__shop"><Icon name="store" size={20} /></span>
            </div>
          ))}
          {/* role: Safari bỏ nghĩa danh sách khi ẩn dấu đầu dòng. */}
          <ol role="list">
            {steps.map((step, i) => (
              <li key={step.title}>
                <span className="lp-roadmap__no" aria-hidden="true">0{i + 1}</span>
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
