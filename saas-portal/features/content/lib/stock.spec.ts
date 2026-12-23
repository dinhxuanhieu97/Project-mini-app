import { digits, refreshStock, stockTone, toStockForm, toStockInput } from './stock';

const one = (quantity: number) => [{ variantId: null, quantity }];

describe('tồn kho trên form sản phẩm (S194)', () => {
  it('sản phẩm chưa từng theo dõi thì không gửi gì, để API bản cũ vẫn nhận', () => {
    expect(toStockInput(toStockForm(null), [])).toBeUndefined();
    expect(toStockInput(toStockForm(undefined), ['a'])).toBeUndefined();
  });
  it('tắt theo dõi thì gửi track false', () => {
    expect(toStockInput({ ...toStockForm(one(3)), track: false }, [])).toEqual({ track: false });
  });
  it('gửi kèm số đang thấy; biến thể mới thêm thì seen null', () => {
    expect(toStockInput(toStockForm(one(3)), [])).toEqual({ track: true, levels: [{ variantId: null, quantity: 3, seen: 3 }] });
    const form = toStockForm([{ variantId: 'a', quantity: 3 }]);
    form.levels.b = { text: '7', seen: null };
    expect(toStockInput(form, ['a', 'b'])).toEqual({
      track: true,
      levels: [
        { variantId: 'a', quantity: 3, seen: 3 },
        { variantId: 'b', quantity: 7, seen: null },
      ],
    });
  });
  it('số trên máy chủ đổi: ô chưa sửa lấy số mới, ô đang gõ giữ nguyên', () => {
    const form = toStockForm([{ variantId: 'a', quantity: 3 }, { variantId: 'b', quantity: 8 }]);
    form.levels.b!.text = '20';
    const next = refreshStock(form, [{ variantId: 'a', quantity: 1 }, { variantId: 'b', quantity: 5 }]);
    expect(next.levels).toEqual({ a: { text: '1', seen: 1 }, b: { text: '20', seen: 5 } });
    expect(refreshStock(form, null)).toMatchObject({ track: true, saved: false, levels: { a: { text: '3', seen: null } } });
  });
  it('ô số chỉ nhận chữ số', () => {
    expect(digits('1.200 cái')).toBe('1200');
    expect(digits('-5')).toBe('5');
  });
  it('0 là hết, tới ngưỡng là sắp hết', () => {
    expect([0, 1, 5, 6].map((n) => stockTone(n, 5))).toEqual(['out', 'low', 'low', undefined]);
  });
});
