import type { Motion } from './motion';

/** Bàn di chuột còn trôi quán tính sau khi nhấc tay: khoảng nghỉ này mới tính là lần cuộn mới. */
const QUIET = 110;

/**
 * Trong khu ghim màn, mỗi lần cuộn, vuốt hay bấm phím sang đúng một mốc.
 * Chỉ đổi vị trí cuộn của trang nên thanh cuộn, nút mục và phần vẽ theo cuộn vẫn chạy như thường.
 * Ở mốc đầu cuộn lên, hoặc mốc cuối cuộn xuống, thì trả lại cho trang.
 */
export function stepScroll({ gsap }: Motion, section: HTMLElement, stops: () => number[]) {
  let moving = false;
  let lastTime = 0;
  let lastSize = 0;
  let touchY: number | null = null;
  let held = false;
  const at = { y: 0 };

  function pinned() {
    const box = section.getBoundingClientRect();
    return box.top <= 1 && box.bottom >= innerHeight - 1;
  }
  const next = (down: boolean) => (down ? stops().find((y) => y > scrollY + 4) : stops().filter((y) => y < scrollY - 4).at(-1));

  function go(y: number) {
    moving = true;
    at.y = scrollY;
    gsap.to(at, {
      y,
      duration: 0.65,
      ease: 'power2.inOut',
      overwrite: true,
      onUpdate: () => window.scrollTo({ top: at.y, behavior: 'instant' }),
      onComplete: () => { moving = false; },
    });
  }

  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || !event.deltaY) return;
    const size = Math.abs(event.deltaY);
    const quiet = event.timeStamp - lastTime > QUIET;
    // Quán tính chỉ nhỏ dần: lực mạnh hẳn lên là người dùng đẩy tiếp; lực lớn mà đều là con lăn chuột.
    const fresh = quiet || size > lastSize * 1.4 + 4 || (size === lastSize && size >= 50);
    lastTime = event.timeStamp;
    lastSize = size;
    if (moving) return event.preventDefault();

    const down = event.deltaY > 0;
    const box = section.getBoundingClientRect();
    // Sắp trôi qua mép khu: dừng ở mốc đầu (hoặc mốc cuối khi đi lên) thay vì nhảy qua.
    const entering = down ? box.top > 1 && box.top <= size : box.bottom < innerHeight - 1 && innerHeight - box.bottom <= size;
    if (entering) {
      event.preventDefault();
      return go(down ? stops()[0]! : stops().at(-1)!);
    }
    if (!pinned()) return;
    if (!fresh) return event.preventDefault();
    const goal = next(down);
    if (goal === undefined) return;
    event.preventDefault();
    go(goal);
  }

  function onTouchStart(event: TouchEvent) {
    held = false;
    touchY = event.touches.length === 1 && (moving || pinned()) ? event.touches[0]!.clientY : null;
  }
  function onTouchMove(event: TouchEvent) {
    if (touchY === null || event.touches.length > 1) return;
    if (held || moving) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    const by = touchY - event.touches[0]!.clientY;
    if (!by) return;
    const goal = next(by > 0);
    if (goal === undefined) {
      touchY = null;
      return;
    }
    // Giữ trang ngay từ đầu cú vuốt, nếu không trình duyệt đã tự cuộn theo tay.
    if (event.cancelable) event.preventDefault();
    if (Math.abs(by) < 24) return;
    held = true;
    go(goal);
  }

  function onKey(event: KeyboardEvent) {
    const down = event.key === 'PageDown' || event.key === 'ArrowDown' || (event.key === ' ' && !event.shiftKey);
    const up = event.key === 'PageUp' || event.key === 'ArrowUp' || (event.key === ' ' && event.shiftKey);
    if (!(down || up) || event.altKey || event.ctrlKey || event.metaKey || !pinned()) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select, summary, video') && event.key === ' ') return;
    const goal = next(down);
    if (goal === undefined && !moving) return;
    event.preventDefault();
    if (!moving) go(goal!);
  }

  addEventListener('wheel', onWheel, { passive: false });
  section.addEventListener('touchstart', onTouchStart, { passive: true });
  section.addEventListener('touchmove', onTouchMove, { passive: false });
  addEventListener('keydown', onKey);
  return () => {
    gsap.killTweensOf(at);
    removeEventListener('wheel', onWheel);
    section.removeEventListener('touchstart', onTouchStart);
    section.removeEventListener('touchmove', onTouchMove);
    removeEventListener('keydown', onKey);
  };
}
