import { hasSpot, markReturn, peekSpot, saveSpot, settleSpot } from './returnSpot';

const anchor = { id: 'c1', top: 700, y: 900 };

describe('nhớ chỗ đang xem khi mở trang chi tiết', () => {
  beforeEach(settleSpot);

  it('chỉ trả lại khi đúng là quay lại, không phải mở từ menu', () => {
    saveSpot('u1:s1', anchor, { page: 2 });
    expect(hasSpot('u1:s1')).toBe(true);
    expect(peekSpot('u1:s1')).toBeUndefined();
    markReturn();
    expect(peekSpot('u1:s1')).toEqual({ anchor, data: { page: 2 } });
  });

  it('không đưa dữ liệu sang người dùng hay cửa hàng khác; dùng xong thì bỏ', () => {
    saveSpot('u1:s1', anchor, {});
    markReturn();
    expect(peekSpot('u1:s2')).toBeUndefined();
    expect(hasSpot('u2:s1')).toBe(false);
    settleSpot();
    markReturn();
    expect(peekSpot('u1:s1')).toBeUndefined();
  });
});
