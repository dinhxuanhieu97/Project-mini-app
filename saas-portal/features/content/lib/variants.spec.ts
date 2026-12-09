import { lowestPrice, toVariantData, toVariantRows } from './variants';

describe('biến thể sản phẩm trên form', () => {
  it('đọc từ dữ liệu đã lưu, thiếu thì rỗng', () => {
    expect(toVariantRows(undefined)).toEqual([]);
    expect(toVariantRows({ variants: [{ id: 'a', name: 'Size M', price: 120000 }] })).toEqual([{ id: 'a', name: 'Size M', price: '120000' }]);
  });
  it('đổi giá gõ có dấu chấm thành số, bỏ dòng trống, giữ mã', () => {
    const rows = [
      { id: 'a', name: ' Size M ', price: '120.000' },
      { id: 'b', name: '', price: '' },
      { id: 'c', name: 'Size L', price: 'abc' },
    ];
    expect(toVariantData(rows)).toEqual([
      { id: 'a', name: 'Size M', price: 120000 },
      { id: 'c', name: 'Size L', price: 'abc' },
    ]);
  });
  it('giá thấp nhất bỏ qua giá chưa hợp lệ', () => {
    expect(lowestPrice([])).toBeUndefined();
    expect(lowestPrice([{ id: 'a', name: 'M', price: '150000' }, { id: 'b', name: 'L', price: '99.000' }, { id: 'c', name: 'XL', price: 'x' }])).toBe(99000);
  });
});
