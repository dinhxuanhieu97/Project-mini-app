import { scrollToShow } from './scrollToShow';

describe('menu trái cuộn tới mục đang mở (S417)', () => {
  const box = { top: 100, bottom: 700, scrollTop: 200 };

  it('mục đang thấy thì không cuộn', () => {
    expect(scrollToShow(box, { top: 300, bottom: 344 })).toBe(200);
  });

  it('mục khuất dưới đáy thì cuộn xuống vừa đủ', () => {
    expect(scrollToShow(box, { top: 900, bottom: 944 })).toBe(200 + 944 - 700 + 8);
  });

  it('mục khuất phía trên thì cuộn lên vừa đủ', () => {
    expect(scrollToShow(box, { top: 40, bottom: 84 })).toBe(200 - (108 - 40));
  });
});
