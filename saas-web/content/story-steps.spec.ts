import { runwayHeight, stepAt, stepThresholds } from './story-steps';

describe('mốc cuộn 3 bước', () => {
  const thresholds = stepThresholds(570, 450, 3);

  it('các mốc cách đều nhau', () => {
    expect(thresholds).toEqual([570, 1020, 1470]);
  });

  it('trước mốc đầu thì chưa bật bước nào', () => {
    expect(stepAt(569, thresholds)).toBeNull();
  });

  it('đúng mốc thì sang bước đó', () => {
    expect(stepAt(570, thresholds)).toBe(0);
    expect(stepAt(1020, thresholds)).toBe(1);
    expect(stepAt(1470, thresholds)).toBe(2);
  });

  it('quá mốc cuối vẫn là bước cuối', () => {
    expect(stepAt(9999, thresholds)).toBe(2);
  });

  it('quãng chạy đủ cho 2 lần đổi bước và giữ thêm bước cuối', () => {
    expect(runwayHeight(450, 3)).toBe(1170);
  });
});
