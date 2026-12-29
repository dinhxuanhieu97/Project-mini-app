/**
 * Chuyển động khu Tính năng theo quãng cuộn. `at` tính bằng số mục: 0 là mục đầu vào chỗ, 1 là mục hai…
 * Âm là đoạn mở đầu (tiêu đề khu, ảnh đầu còn mờ phía sau).
 */
export const INTRO = 0.6;
/** Mục cuối vào chỗ rồi đứng yên một đoạn trước khi khu này trôi đi. */
export const journeyLength = (count: number) => INTRO + count - 0.35;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => 1 - (1 - n) ** 3;

export const journeyAt = (progress: number, count: number) => clamp(progress) * journeyLength(count) - INTRO;

/** Chữ: vào từ dưới, ra phía trên. Tiêu đề khu dùng index -1, chỉ có đoạn ra. */
export function textAt(at: number, index: number, count: number) {
  const intro = index < 0;
  const enter = intro ? 1 : clamp((at - index + 0.2) / 0.2);
  const leave = intro ? clamp((at - 0.2) / 0.2) : index === count - 1 ? 0 : clamp((at - index - 0.6) / 0.2);
  return { opacity: String(enter * (1 - leave)), transform: `translateY(${(1 - enter - leave) * 24}px)` };
}

/** Ảnh: bay từ chiều sâu, nghiêng xen kẽ trái phải, vào chỗ rồi ngả dần ra sau khi ảnh kế tiếp tới. */
export function panelAt(at: number, index: number) {
  const q = at - index;
  const raw = ease(clamp((q + 0.5) / 0.5));
  // Ảnh đầu đã nằm mờ sẵn sau tiêu đề khu để đoạn mở đầu không trống.
  const enter = index === 0 ? Math.max(raw, 0.87) : raw;
  const away = 1 - enter;
  // Lùi theo % chiều cao ảnh để mép trên luôn ló ra sau ảnh mới, ở mọi cỡ màn.
  const back = Math.max(0, q - 0.5);
  const opacity = (index === 0 ? 0.4 + 0.6 * raw : clamp(enter * 1.2)) * clamp(1 - back * 0.4);
  return {
    opacity: opacity.toFixed(3),
    transform: `perspective(1800px) translate3d(0, calc(${(160 * away).toFixed(1)}px - ${(24 * back).toFixed(1)}%), ${(-1400 * away - 260 * back).toFixed(1)}px) rotateX(${(-18 * away + 7 * back).toFixed(2)}deg) rotateY(${((index % 2 ? 32 : -32) * away).toFixed(2)}deg)`,
  };
}
