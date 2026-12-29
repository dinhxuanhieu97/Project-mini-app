import { videoSteps, videoStepAt } from './video-steps';

describe('chú thích video tạo cửa hàng', () => {
  it('bắt đầu ở giây 0 và có năm mốc tăng dần', () => {
    expect(videoSteps).toHaveLength(5);
    expect(videoSteps[0]!.start).toBe(0);
    videoSteps.slice(1).forEach(({ start }, i) => expect(start).toBeGreaterThan(videoSteps[i]!.start));
  });

  it('đổi đúng tại mốc, kể cả khi tua lùi và chạy lặp', () => {
    videoSteps.forEach(({ start }, i) => {
      expect(videoStepAt(start - 0.001)).toBe(Math.max(0, i - 1));
      expect(videoStepAt(start)).toBe(i);
    });
    expect(videoStepAt(100)).toBe(4);
    expect(videoStepAt(0)).toBe(0);
    expect(videoStepAt(NaN)).toBe(0);
  });
});
