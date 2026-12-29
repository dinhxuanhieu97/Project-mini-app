'use client';

import { useEffect } from 'react';
import { withMotion, type Later, type Motion } from './motion';

/** Phần đi theo tiêu đề của khối, hiện nối tiếp sau khi tiêu đề vào chỗ. */
const FOLLOW = '.lead, .home-checks li, .btn, .note, .more, .faq details, .home-templates__all, .home-try__devices span';

/** Tiêu đề hiện từng từ, nét cọ quét sau cùng. Xong thì trả tiêu đề về đúng HTML ban đầu. */
function title({ gsap, SplitText }: Motion, heading: HTMLElement) {
  const split = SplitText.create(heading, { type: 'words', aria: 'none' });
  const line = gsap.timeline({ onComplete: () => split.revert() });
  line.from(split.words, { opacity: 0, y: '0.7em', rotationX: -50, transformOrigin: '50% 100%', duration: 0.7, stagger: 0.05, ease: 'power3.out' });
  const brush = heading.querySelectorAll('.home-brush svg');
  if (brush.length) line.fromTo(brush, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.6, ease: 'power2.inOut' }, '-=0.35');
  return line;
}

/** Khối nào có `data-fade` thì hiện khi cuộn tới; kiểu hiện tùy khối. */
function reveal(motion: Motion, later: Later) {
  const { gsap } = motion;
  const enter = (el: HTMLElement, i: number) => {
    const heading = el.matches('h2') ? el : el.querySelector<HTMLElement>('h2');
    el.dataset.fade = 'in';
    gsap.set(el, { opacity: 1 });
    if (heading) {
      const rest = el.querySelectorAll(FOLLOW);
      const line = title(motion, heading);
      if (rest.length) line.from(rest, { opacity: 0, y: 24, duration: 0.6, stagger: 0.07, ease: 'power3.out', clearProps: 'opacity,transform' }, 0.25);
      return;
    }
    const wide = innerWidth >= 900;
    const from: gsap.TweenVars = el.matches('.home-tpl-grid > li')
      ? { y: 90, rotationX: 24, scale: 0.94, transformPerspective: 1100, transformOrigin: '50% 100%' }
      : el.matches('.home-plan') && wide
        // Hai thẻ bên xòe ra từ sau thẻ Miễn phí. Thẻ mua thêm thứ nhất nằm bên trái.
        ? el.matches('.home-dark') ? { y: 80, scale: 0.94 } : { x: el.matches(':nth-child(2)') ? 160 : -160, rotation: el.matches(':nth-child(2)') ? 7 : -7, scale: 0.9, delay: 0.2 }
        : { y: 44 };
    gsap.from(el, { opacity: 0, duration: 0.9, delay: Math.min(i, 5) * 0.08, ease: 'power3.out', clearProps: 'opacity,transform', ...from });
  };
  const io = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach(({ target }, i) => {
      io.unobserve(target);
      later(() => enter(target as HTMLElement, i));
    });
  }, { rootMargin: '0px 0px -12% 0px' });
  // Chỉ ẩn khối còn nằm dưới màn: khối đã thấy thì để yên, không nháy.
  const items = [...document.querySelectorAll<HTMLElement>('.home [data-fade]')].filter((el) => el.getBoundingClientRect().top > innerHeight);
  for (const el of items) {
    el.dataset.fade = 'wait';
    gsap.set(el, { opacity: 0 });
    io.observe(el);
  }
  return () => {
    io.disconnect();
    for (const el of items) el.dataset.fade = 'in';
  };
}

/** Đầu trang: màn chờ tan thì tiêu đề dựng lên, cửa sổ video ngả từ sâu ra; cuộn đi thì lùi lại. */
function hero(motion: Motion, later: Later) {
  const { gsap } = motion;
  const root = document.documentElement;
  const film = document.querySelector<HTMLElement>('.home-film')!;
  const frame = film.querySelector<HTMLElement>('.home-window')!;
  const copy = film.previousElementSibling as HTMLElement;
  gsap.set(film, { perspective: 1400 });

  let watch: MutationObserver | undefined;
  if (root.dataset.loading === 'on') {
    watch = new MutationObserver(() => {
      watch!.disconnect();
      later(() => {
        title(motion, copy.querySelector('h1')!);
        gsap.from(copy.querySelectorAll('.lead, .actions, .note'), { opacity: 0, y: 28, duration: 0.7, stagger: 0.1, delay: 0.3, ease: 'power3.out', clearProps: 'opacity,transform' });
        gsap.from(frame, { y: 90, rotationX: 28, rotationY: -14, scale: 0.88, duration: 1.3, ease: 'power3.out' });
      });
    });
    watch.observe(root, { attributes: true, attributeFilter: ['data-loading'] });
  }

  // Màn hẹp video nằm dưới chữ: hai khối trôi ngược nhau sẽ đè lên nút, nên để yên.
  const wide = <T,>(value: T, still: T) => () => (innerWidth >= 900 ? value : still);
  const leave = { trigger: '.home-hero', start: 'top top', end: 'bottom top', scrub: 0.6, invalidateOnRefresh: true };
  // Ghi rõ điểm đầu là 1: lúc này màn chờ còn đang ẩn khối chữ, để GSAP tự đọc thì chữ kẹt ở 0.
  gsap.fromTo(copy, { y: 0, opacity: 1 }, { y: wide(70, 0), opacity: wide(0.25, 1), ease: 'none', scrollTrigger: leave });
  gsap.to(film, { y: wide(-36, 0), scale: wide(0.94, 1), ease: 'none', scrollTrigger: leave });

  return () => watch?.disconnect();
}

/** Các hình minh họa chạy theo tay cuộn. */
function scenes({ gsap }: Motion) {
  // Ba máy xòe ra như quạt.
  const [left, , right] = document.querySelectorAll('.home-needs__phones > div');
  const fan = gsap.timeline({ defaults: { ease: 'power2.out', x: 0, y: 0 }, scrollTrigger: { trigger: '.home-needs__phones', start: 'top 85%', end: 'center 50%', scrub: 0.8 } });
  fan.fromTo(left!, { xPercent: 0, yPercent: 0, rotation: 0 }, { xPercent: -86, yPercent: 4, rotation: -12 }, 0);
  fan.fromTo(right!, { xPercent: 0, yPercent: 0, rotation: 0 }, { xPercent: 86, yPercent: 4, rotation: 12 }, 0);
  fan.fromTo('.home-needs__phones > div:nth-child(2)', { scale: 0.86 }, { scale: 1 }, 0);

  // Đơn, lịch, khách chảy về cửa hàng; chỉ chạy khi khu này trong màn.
  const data = { trigger: '.home-data__arc', start: 'top 80%', toggleActions: 'play pause resume pause' };
  gsap.from('.home-data__arc span', { scale: 0, opacity: 0, duration: 0.7, stagger: { each: 0.09, from: 'end' }, ease: 'back.out(1.8)', clearProps: 'opacity,transform', scrollTrigger: { trigger: '.home-data__arc', start: 'top 80%' } });
  const flow = gsap.timeline({ repeat: -1, scrollTrigger: data });
  document.querySelectorAll('.home-data__arc circle').forEach((dot, i) => {
    const [cx, cy] = ([[84, 240], [366, 125], [250, 78]] as const)[i]!;
    flow.fromTo(dot, { attr: { cx, cy }, opacity: 0 }, { attr: { cx: 250, cy: 200 + (i === 0 ? 40 : 0) }, duration: 1.8, ease: 'power1.in' }, i * 0.6);
    flow.to(dot, { opacity: 1, duration: 0.3 }, i * 0.6);
    flow.to(dot, { opacity: 0, duration: 0.25 }, i * 0.6 + 1.55);
  });

  gsap.from('.home-tools__orbit', { scale: 0.72, ease: 'power2.out', scrollTrigger: { trigger: '.home-tools__orbit', start: 'top 95%', end: 'center 55%', scrub: 0.8 } });
  gsap.from('.home-try .wrap', { scale: 0.86, ease: 'power1.out', scrollTrigger: { trigger: '.home-try', start: 'top bottom', end: 'center 60%', scrub: 0.6 } });
}

/** Toàn bộ chuyển động của trang chủ, trừ khu Tính năng và Bốn bước (tự lo trong component của mình). */
export function HomeMotion() {
  useEffect(() => withMotion((motion, later) => {
    const stopReveal = reveal(motion, later);
    const stopHero = hero(motion, later);
    scenes(motion);
    // Lọc mẫu, "Xem thêm" hay mở câu hỏi làm trang dài ngắn khác đi: tính lại mốc cuộn.
    let timer = 0;
    const size = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => motion.ScrollTrigger.refresh(), 200);
    });
    size.observe(document.body);
    return () => {
      clearTimeout(timer);
      size.disconnect();
      stopReveal();
      stopHero();
    };
  }), []);
  return null;
}
