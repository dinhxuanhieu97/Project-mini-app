import { INTRO, journeyAt, panelAt, textAt } from './workspace-motion';

const alpha = (s: { opacity: string }) => Number(s.opacity);

describe('chuyển động khu Tính năng', () => {
  it('mở đầu: hiện tiêu đề khu, chưa hiện chữ của mục nào, ảnh đầu còn mờ', () => {
    const at = journeyAt(0, 3);
    expect(at).toBe(-INTRO);
    expect(alpha(textAt(at + INTRO, -1, 3))).toBe(1);
    expect([0, 1, 2].map((i) => alpha(textAt(at, i, 3)))).toEqual([0, 0, 0]);
    expect(alpha(panelAt(at, 0))).toBeCloseTo(0.4);
  });

  it('mỗi mục có lúc chỉ mình nó hiện rõ, ảnh nằm thẳng', () => {
    for (const i of [0, 1, 2]) {
      const at = i + 0.3;
      expect([0, 1, 2].map((n) => alpha(textAt(at, n, 3)))).toEqual([0, 1, 2].map((n) => Number(n === i)));
      expect(alpha(textAt(at + INTRO, -1, 3))).toBe(0);
      expect(alpha(panelAt(at, i))).toBe(1);
      expect(panelAt(at, i).transform).toMatch(/translate3d\(0, calc\(0\.0px - 0\.0%\), -?0\.0px\) rotateX\(0\.00deg\) rotateY\(-?0\.00deg\)/);
    }
  });

  it('cuộn hết khu: mục cuối vẫn hiện', () => {
    const at = journeyAt(2, 3);
    expect(alpha(textAt(at, 2, 3))).toBe(1);
    expect(alpha(panelAt(at, 2))).toBeGreaterThan(0.9);
  });
});
