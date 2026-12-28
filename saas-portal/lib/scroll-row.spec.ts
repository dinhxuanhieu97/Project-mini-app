import { centerOf, hiddenSides, stillPlaced } from './scroll-row';

const row = (scrollLeft: number, clientWidth = 300, scrollWidth = 700) => ({ scrollLeft, clientWidth, scrollWidth });

describe('hàng cuộn ngang', () => {
  it('đưa mục vào giữa, mục ở hai đầu thì dừng ở đầu mút', () => {
    expect(centerOf(row(0), { offsetLeft: 300, offsetWidth: 100 })).toBe(200);
    expect(centerOf(row(0), { offsetLeft: 0, offsetWidth: 100 })).toBe(0);
    expect(centerOf(row(0), { offsetLeft: 600, offsetWidth: 100 })).toBe(400);
  });

  it('hàng đủ chỗ thì không cuộn và không mờ mép nào', () => {
    expect(centerOf(row(0, 800), { offsetLeft: 600, offsetWidth: 100 })).toBe(0);
    expect(hiddenSides(row(0, 700))).toEqual({ left: false, right: false });
  });

  it('mờ đúng phía còn mục, bỏ qua lệch 1px do làm tròn', () => {
    expect(hiddenSides(row(0))).toEqual({ left: false, right: true });
    expect(hiddenSides(row(200))).toEqual({ left: true, right: true });
    expect(hiddenSides(row(399.4))).toEqual({ left: true, right: false });
    expect(hiddenSides(row(0.6))).toEqual({ left: false, right: true });
  });

  it('phân biệt người dùng tự vuốt với hàng bị kéo về vì rộng ra', () => {
    expect(stillPlaced(row(200.5), 200)).toBe(true);
    expect(stillPlaced(row(320), 200)).toBe(false);
    // Đang ở đầu mút 400, hàng rộng thêm 100 thì đầu mút mới là 300.
    expect(stillPlaced(row(300, 400), 400)).toBe(true);
  });
});
