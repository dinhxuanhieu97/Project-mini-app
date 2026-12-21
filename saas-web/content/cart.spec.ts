import { cartSummary, changeCount, MAX_PER_DISH } from './cart';

const dishes = [{ id: 'a', price: 55000 }, { id: 'b', price: 60000 }];

describe('giỏ hàng thử', () => {
  it('thêm một món từ giỏ trống', () => {
    expect(changeCount({}, 'a', 1)).toEqual({ a: 1 });
  });

  it('không xuống dưới 0', () => {
    expect(changeCount({ a: 0 }, 'a', -1)).toEqual({ a: 0 });
  });

  it('không quá số tối đa mỗi món', () => {
    expect(MAX_PER_DISH).toBe(9);
    expect(changeCount({ a: 9 }, 'a', 1)).toEqual({ a: 9 });
  });

  it('cộng tổng số món và tổng tiền', () => {
    expect(cartSummary({ a: 2, b: 1 }, dishes)).toEqual({ items: 3, total: 170000 });
  });

  it('giỏ trống là 0', () => {
    expect(cartSummary({}, dishes)).toEqual({ items: 0, total: 0 });
  });
});
