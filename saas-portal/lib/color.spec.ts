import { HexColor } from '@saas/schema';
import { colorPending, parseColor } from './color';

describe('parseColor', () => {
  it.each([
    ['#2242E2', '#2242e2'],
    ['  2242e2 ', '#2242e2'],
    ['#fff', '#ffffff'],
    ['#2242e280', '#2242e280'],
  ])('nhận %p', (input, out) => {
    expect(parseColor(input)).toBe(out);
    expect(HexColor.safeParse(out).success).toBe(true);
  });

  it.each(['', '#', '#12', '#12345', '#1234567', 'xanh', '#gggggg', 'rgb(1,2,3)', '##fff'])('từ chối %p', (input) => {
    expect(parseColor(input)).toBeNull();
  });
});

describe('colorPending', () => {
  it('chỉ khác cách viết thì không tính là thay đổi', () => {
    expect(colorPending('2242E2', '#2242e2')).toBe(false);
    expect(colorPending('#2242e2', '#2242E2')).toBe(false);
    expect(colorPending('', '')).toBe(false);
  });

  it('màu khác, đang gõ dở hoặc xóa trống thì chờ xác nhận', () => {
    expect(colorPending('#000000', '#2242e2')).toBe(true);
    expect(colorPending('#22', '#2242e2')).toBe(true);
    expect(colorPending('', '#2242e2')).toBe(true);
    expect(colorPending('#fff', '')).toBe(true);
  });
});
