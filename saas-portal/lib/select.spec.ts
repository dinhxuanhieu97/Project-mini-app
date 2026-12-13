import { matchTyped, placeMenu, selectKey } from './select';

const closed = { open: false, active: 0, selected: 9, count: 24 };
const open = { open: true, active: 9, selected: 9, count: 24 };

describe('selectKey', () => {
  it('mở danh sách ở mục đang chọn bằng mũi tên, Enter hoặc Space', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', ' ']) expect(selectKey(key, closed)).toEqual({ open: true, active: 9 });
  });
  it('di chuyển trong danh sách và dừng ở hai đầu', () => {
    expect(selectKey('ArrowDown', open)).toEqual({ open: true, active: 10 });
    expect(selectKey('PageDown', { ...open, active: 20 })).toEqual({ open: true, active: 23 });
    expect(selectKey('PageUp', open)).toEqual({ open: true, active: 0 });
    expect(selectKey('ArrowUp', { ...open, active: 0 })).toEqual({ open: true, active: 0 });
    expect(selectKey('End', open)).toEqual({ open: true, active: 23 });
    expect(selectKey('Home', open)).toEqual({ open: true, active: 0 });
  });
  it('Enter chọn mục đang trỏ, Esc đóng mà không chọn', () => {
    expect(selectKey('Enter', { ...open, active: 7 })).toEqual({ open: false, active: 7, pick: 7 });
    expect(selectKey('Escape', open)).toEqual({ open: false, active: 9 });
  });
  it('bỏ qua phím không liên quan, kể cả Esc khi đang đóng', () => {
    expect(selectKey('Tab', open)).toBeNull();
    expect(selectKey('Escape', closed)).toBeNull();
    expect(selectKey('a', closed)).toBeNull();
  });
});

describe('matchTyped', () => {
  const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
  it('gõ số thì nhảy tới mục bắt đầu bằng số đó', () => {
    expect(matchTyped(minutes, '3', 0)).toBe(30);
    expect(matchTyped(minutes, '45', 30)).toBe(45);
    expect(matchTyped(minutes, '05', 45)).toBe(5);
  });
  it('gõ một ký tự lặp lại thì chuyển sang mục khớp kế tiếp', () => {
    expect(matchTyped(minutes, '3', 30)).toBe(31);
  });
  it('không khớp thì trả -1', () => {
    expect(matchTyped(minutes, 'x', 0)).toBe(-1);
  });
});

describe('placeMenu', () => {
  it('mở xuống khi đủ chỗ, cao tối đa 320px', () => {
    expect(placeMenu({ top: 200, bottom: 248 }, { top: 80, bottom: 900 })).toEqual({ up: false, maxHeight: 320 });
  });
  it('mở lên khi phía dưới chật hơn phía trên', () => {
    expect(placeMenu({ top: 600, bottom: 648 }, { top: 80, bottom: 720 })).toEqual({ up: true, maxHeight: 320 });
  });
  it('thu chiều cao theo chỗ trống nhưng không thấp hơn ba dòng', () => {
    expect(placeMenu({ top: 150, bottom: 198 }, { top: 80, bottom: 420 })).toEqual({ up: false, maxHeight: 210 });
    expect(placeMenu({ top: 90, bottom: 138 }, { top: 80, bottom: 200 })).toEqual({ up: false, maxHeight: 144 });
  });
});
