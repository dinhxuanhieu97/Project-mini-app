/**
 * Cửa vào chung của GSAP trên trang chủ. Tải sau khi trang đã hiện nên không làm chậm lần mở đầu.
 * `setup` chỉ chạy khi khách không bật giảm chuyển động; đổi tùy chọn giữa chừng thì GSAP trả mọi thứ về như chưa chạy.
 * Giấy phép GSAP: dùng trên trang web thì miễn phí, KHÔNG dùng để làm công cụ cho khách tự dựng hiệu ứng (Trình dựng ở Portal).
 */
async function load() {
  const [{ gsap }, { ScrollTrigger }, { SplitText }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
    import('gsap/SplitText'),
  ]);
  gsap.registerPlugin(ScrollTrigger, SplitText);
  return { gsap, ScrollTrigger, SplitText };
}

export type Motion = Awaited<ReturnType<typeof load>>;
/** Chạy `fn` trong phạm vi được dọn: dùng cho hiệu ứng tạo sau, trong callback. */
export type Later = (fn: () => void) => void;

export function withMotion(setup: (motion: Motion, later: Later) => void | (() => void), query = '(prefers-reduced-motion: no-preference)', failed?: () => void) {
  let media: gsap.MatchMedia | undefined;
  let gone = false;
  load().then((motion) => {
    if (gone) return;
    media = motion.gsap.matchMedia();
    media.add(query, (context) => setup(motion, (fn) => { context.add(fn); }));
  }, () => {
    // Không tải được GSAP: trang vẫn đủ nội dung, chỉ không có hiệu ứng.
    if (!gone) failed?.();
  });
  return () => {
    gone = true;
    media?.revert();
  };
}
