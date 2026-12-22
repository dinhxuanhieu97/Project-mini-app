import { readMoney, readShippingForm, shippingExample, shippingToForm, tidyMoney } from './shipping';

const form = { delivery: true, pickup: false, fee: '', freeFrom: '' };

describe('biểu mẫu Giao hàng', () => {
  it('đọc số tiền gõ nhiều kiểu, từ chối số âm, số lẻ và chữ', () => {
    expect(['15000', '15.000', '15,000', ' 15.000đ ', '0', ''].map(readMoney)).toEqual([15000, 15000, 15000, 15000, 0, null]);
    for (const bad of ['-5', '15k', '1.5', '15.00', 'abc']) expect(readMoney(bad)).toBeNaN();
    expect([tidyMoney('15000'), tidyMoney('15k'), tidyMoney('')]).toEqual(['15.000', '15k', '']);
  });

  it('đọc rồi ghi lại giữ nguyên; trống nghĩa là báo riêng', () => {
    const saved = { delivery: true, pickup: true, fee: 15000, freeFrom: 300000, visibleBranches: 1 };
    expect(shippingToForm(saved)).toEqual({ delivery: true, pickup: true, fee: '15.000', freeFrom: '300.000' });
    expect(readShippingForm(shippingToForm(saved))).toEqual({ input: { delivery: true, pickup: true, fee: 15000, freeFrom: 300000 }, errors: {} });
    expect(readShippingForm(form)).toEqual({ input: { delivery: true, pickup: false, fee: null, freeFrom: null }, errors: {} });
  });

  it('báo lỗi đúng ô', () => {
    expect(readShippingForm({ ...form, delivery: false }).errors.methods).toContain('ít nhất một cách');
    expect(Object.keys(readShippingForm({ ...form, fee: '15k' }).errors)).toEqual(['fee']);
    expect(Object.keys(readShippingForm({ ...form, fee: '10000001' }).errors)).toEqual(['fee']);
    expect(Object.keys(readShippingForm({ ...form, freeFrom: '300000' }).errors)).toEqual(['fee']);
    expect(Object.keys(readShippingForm({ ...form, fee: '0', freeFrom: '300000' }).errors)).toEqual(['freeFrom']);
    expect(Object.keys(readShippingForm({ ...form, fee: '15000', freeFrom: '0' }).errors)).toEqual(['freeFrom']);
  });

  it('tắt giao tận nơi thì ô đang ẩn không chặn việc lưu', () => {
    expect(readShippingForm({ delivery: false, pickup: true, fee: '15k', freeFrom: '300000' })).toEqual({ input: { delivery: false, pickup: true, fee: null, freeFrom: null }, errors: {} });
    expect(readShippingForm({ delivery: false, pickup: true, fee: '15000', freeFrom: '300000' }).input).toMatchObject({ fee: 15000, freeFrom: 300000 });
  });

  it('câu ví dụ đổi theo số đang nhập', () => {
    expect(shippingExample(form)).toContain('báo riêng');
    expect(shippingExample({ ...form, fee: '0' })).toContain('miễn phí');
    expect(shippingExample({ ...form, fee: '15000' })).toBe('Đơn 200.000đ: khách trả 215.000đ.');
    expect(shippingExample({ ...form, fee: '15000', freeFrom: '300000' })).toBe('Đơn 200.000đ: khách trả 215.000đ. Đơn từ 300.000đ: miễn phí giao.');
    expect(shippingExample({ ...form, fee: '15000', freeFrom: '150000' })).toBe('Đơn 75.000đ: khách trả 90.000đ. Đơn từ 150.000đ: miễn phí giao.');
    expect(shippingExample({ ...form, fee: '15k' })).toBeUndefined();
  });
});
