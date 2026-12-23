import { billFor } from './orders';

describe('tiền ở hộp mua tiện ích', () => {
  it.each([
    [149, 0, { used: 0, due: 149, left: 0 }],
    [149, 20, { used: 20, due: 129, left: 0 }],
    [149, 149, { used: 149, due: 0, left: 0 }],
    [149, 200, { used: 149, due: 0, left: 51 }],
  ])('giá %i, ví có %i', (price, balance, bill) => expect(billFor(price, balance)).toEqual(bill));
});
