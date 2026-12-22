'use client';

import { PhoneMockup } from '@saas/ui';
import { useEffect, useRef, useState } from 'react';
import { previewDishes, previewPrice, type PreviewDish } from '../content/order-preview';
import { shotUrl } from '../content/shot-url';
import { portal } from '../content/site';
import { runwayHeight, stepAt, stepThresholds } from '../content/story-steps';
import { Icon } from './Icon';
import { HomeOrderPreview } from './HomeOrderPreview';

const menuShot = shotUrl('phone-fnb.webp');
const mobileMenuShot = shotUrl('phone-fnb-hero-mobile.avif');
const mobileMenuMedia = '(max-width: 899px)';

const steps = [
  { title: 'Mở thực đơn', detail: 'Khách xem danh mục, ảnh và giá món ngay trên điện thoại.', result: 'Thực đơn Bếp Góc Phố', preview: 'menu' },
  { title: 'Xem giỏ hàng', detail: 'Khách thêm món, chỉnh số lượng rồi kiểm tra giỏ trước khi đặt.', result: 'Giỏ hàng có món khách đã chọn', preview: 'cart' },
  { title: 'Nhận xác nhận', detail: 'Sau khi đặt thành công, khách thấy mã đơn. Cửa hàng nhận đơn trong trang quản trị.', result: 'Khách thấy mã đơn để theo dõi', preview: 'confirmed' },
] as const;

/** Quãng cuộn mỗi bước 01, 02, 03, tính theo chiều cao màn (S332: trước đây ~117px, đổi màn quá nhanh). */
const STEP_SCROLL = 0.5;

export function HomeStory() {
  const scene = useRef<HTMLElement>(null);
  const device = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [dish, setDish] = useState<PreviewDish>(previewDishes[0]);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const root = scene.current!;
    const desktop = window.matchMedia('(min-width: 900px) and (min-height: 660px) and (prefers-reduced-motion: no-preference)');
    let stopMotion: (() => void) | undefined;
    let generation = 0;

    async function syncMotion() {
      const pending = ++generation;
      stopMotion?.();
      stopMotion = undefined;
      if (!desktop.matches) return;

      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
        if (pending !== generation) return;

        gsap.registerPlugin(ScrollTrigger);
        const buttons = [...root.querySelectorAll<HTMLButtonElement>('.home-step')];
        const journey = root.querySelector<HTMLElement>('.home-journey')!;
        const inner = root.querySelector<HTMLElement>('.home-journey__inner')!;
        const runway = root.querySelector<HTMLElement>('.home-journey__runway')!;
        /**
         * S332: cột 3 bước dính (sticky) khi nút 01 chạm 55% màn; mỗi bước giữ STEP_SCROLL × chiều cao màn rồi mới sang bước sau.
         * Đo theo vị trí tự nhiên (không tính phần dính) nên đúng cả khi làm mới lúc đang dính.
         */
        const geometry = () => {
          const vh = window.innerHeight;
          const step = Math.round(vh * STEP_SCROLL);
          const rel0 = buttons[0]!.getBoundingClientRect().top - inner.getBoundingClientRect().top;
          const top = Math.max(88, Math.round(vh * 0.55 - rel0));
          const innerTop = journey.getBoundingClientRect().top + window.scrollY + parseFloat(getComputedStyle(journey).paddingTop);
          const first = innerTop + rel0 - (top + rel0);
          return { step, top, first };
        };
        let thresholds: number[] = [];
        let scrollStep: number | null = null;
        root.dataset.motion = 'ready';
        const context = gsap.context(() => {
          // Thẻ Giỏ hàng bay vào chân màn điện thoại. Đo bằng offset (không tính transform) nên đúng cả khi máy đang nghiêng.
          const dockShift = () => {
            const dock = root.querySelector<HTMLElement>('.home-dock');
            const anchor = root.querySelector<HTMLElement>('.home-dock-anchor');
            const phone = device.current;
            if (!dock || !anchor || !phone) return { x: 0, y: 0 };
            return {
              x: phone.offsetLeft + phone.offsetWidth / 2 - (anchor.offsetLeft + dock.offsetLeft + dock.offsetWidth / 2),
              y: phone.offsetTop + phone.offsetHeight * 0.86 - (anchor.offsetTop + dock.offsetTop + dock.offsetHeight / 2),
            };
          };
          gsap.timeline({
            scrollTrigger: {
              trigger: root,
              invalidateOnRefresh: true,
              start: 'top top',
              end: 'bottom top',
              scrub: true,
              onRefresh: () => {
                const { step, top, first } = geometry();
                inner.style.top = `${top}px`;
                runway.style.height = `${runwayHeight(step, buttons.length)}px`;
                thresholds = stepThresholds(first, step, buttons.length);
              },
              onUpdate: ({ scroll }) => {
                const nextStep = stepAt(scroll(), thresholds);
                if (nextStep === scrollStep) return;
                // Giữ bước người xem vừa chọn cho đến khi cuộn qua mốc bước khác.
                scrollStep = nextStep;
                setActive(nextStep);
              },
            },
          })
            .to('.home-device', { rotateY: 0, rotateZ: 0, y: 0, duration: 0.28, ease: 'none' }, 0)
            // Parallax nhẹ: hai lớp nền trôi khác nhịp với điện thoại.
            .to('.home-halo', { y: 44, scale: 0.92, duration: 0.65, ease: 'none' }, 0)
            .to('.home-orbit', { y: -36, rotate: 14, duration: 0.65, ease: 'none' }, 0);

          // Thẻ khớp vào màn đúng lúc bước "Mở thực đơn" bật (bước bật khi nút chạm 55% chiều cao màn).
          gsap.timeline({
            scrollTrigger: { trigger: root, start: 'top top', end: () => geometry().first, scrub: true, invalidateOnRefresh: true },
          })
            .to('.home-dock', { x: () => dockShift().x, y: () => dockShift().y, rotate: 0, scale: 0.6, duration: 1, ease: 'power2.in' }, 0)
            .to('.home-dock', { opacity: 0, duration: 0.2, ease: 'none' }, 0.8);
        }, root);
        stopMotion = () => {
          context.revert();
          inner.style.top = '';
          runway.style.height = '';
          delete root.dataset.motion;
        };
      } catch {
        delete root.dataset.motion;
        // Khi tải phần chuyển động thất bại, ảnh và điều khiển vẫn dùng được.
      }
    }

    // Cho trình duyệt vẽ nội dung và ảnh hero trước khi tải phần chuyển động.
    const frame = requestAnimationFrame(() => {
      void syncMotion();
      desktop.addEventListener('change', syncMotion);
    });
    return () => {
      cancelAnimationFrame(frame);
      ++generation;
      desktop.removeEventListener('change', syncMotion);
      stopMotion?.();
    };
  }, []);

  function selectStep(index: number) {
    setActive(index);
    setAnnouncement(steps[index]!.result);
  }

  function showStep(index: number) {
    selectStep(index);
    if (!window.matchMedia(mobileMenuMedia).matches) return;
    device.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    device.current?.focus({ preventScroll: true });
  }

  return (
    <section className="home-story" ref={scene} aria-label="Zalo Mini App cho cửa hàng">
      <div className="wrap home-story__grid">
        <div className="home-intro">
          <h1>Tạo Zalo Mini App <span>bán hàng và đặt lịch</span></h1>
          <p className="home-lead">Chọn mẫu, kéo thả để dựng cửa hàng và quản lý đơn hàng, lịch hẹn ở một nơi.</p>
          <div className="actions home-actions">
            <a className="btn home-primary" href={portal.register}>Tạo cửa hàng miễn phí <Icon name="arrow" size={19} /></a>
            <a className="home-link" href={portal.templates}>Xem kho mẫu</a>
          </div>
          <p className="home-note">Bạn có thể dựng và xem thử trên web. Bản trong Zalo đang hoàn thiện.</p>
        </div>

        <div className="home-stage-track">
          <figure className="home-stage" aria-label="Minh họa mẫu Bếp Góc Phố">
            <div className="home-halo" aria-hidden="true" />
            <div className="home-orbit" aria-hidden="true" />
            <div className="home-device" id="minh-hoa-dat-mon" ref={device} tabIndex={-1} role="group" aria-label="Điện thoại minh họa đơn hàng">
              <PhoneMockup>
                <div className="home-device__screen">
                  <link rel="preload" as="image" href={mobileMenuShot} media={mobileMenuMedia} type="image/avif" fetchPriority="high" />
                  <link rel="preload" as="image" href={menuShot} media="(min-width: 900px)" fetchPriority="high" />
                  <picture>
                    <source srcSet={mobileMenuShot} media={mobileMenuMedia} type="image/avif" />
                    <img src={menuShot} width={600} height={1216} alt="Trang thực đơn của mẫu Mini App Bếp Góc Phố" fetchPriority="high" aria-hidden={active !== null} />
                  </picture>
                  {active !== null && (
                    <HomeOrderPreview key={active} screen={steps[active]!.preview} dish={dish} onDishChange={setDish} onAction={() => {
                      device.current?.focus({ preventScroll: true });
                      selectStep((active + 1) % steps.length);
                    }} />
                  )}
                </div>
              </PhoneMockup>
            </div>
            <div className="home-dock-anchor" aria-hidden="true" data-inactive={active !== null || undefined}>
              <div className="home-dock">
                <span><Icon name="receipt" size={21} /></span>
                <div><strong>Giỏ hàng</strong><small>1 món · {previewPrice(dish.price)}</small></div>
              </div>
            </div>
            <figcaption>Bản xem thử · Bếp Góc Phố</figcaption>
          </figure>
        </div>

        <div className="home-journey">
          <div className="home-journey__inner">
          <h2>Một đơn hàng bắt đầu thế nào?</h2>
          <ol className="home-steps">
            {steps.map((item, index) => (
              <li key={item.title}>
                <button className="home-step" type="button" aria-pressed={active === index} aria-controls="minh-hoa-dat-mon" onClick={() => showStep(index)}>
                  <span className="home-step__number" aria-hidden="true">0{index + 1}</span>
                  <span>{item.title}</span>
                  <Icon name="arrow" size={18} />
                </button>
                <p>{item.detail}</p>
                {active === index && <p className="home-step__result" aria-hidden="true">{item.result}</p>}
              </li>
            ))}
          </ol>
          <p className="sr-only" role="status">{announcement}</p>
          <a className="home-link home-sample" href={portal.template('fnb')}>Xem mẫu Bếp Góc Phố <Icon name="arrow" size={17} /></a>
          </div>
          {/* Quãng cuộn cho 3 bước khi có chuyển động: cột chữ đứng yên, mỗi bước giữ STEP_SCROLL chiều cao màn (S332). */}
          <div className="home-journey__runway" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
