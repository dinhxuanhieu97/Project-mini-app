import { CustomerUpdate, MAX_CUSTOMER_TAGS } from './customer';

describe('CustomerUpdate', () => {
  it('dọn khoảng trắng và bỏ nhãn trùng không phân biệt hoa thường', () => {
    expect(CustomerUpdate.parse({ tags: ['  Khách   quen ', 'KHÁCH QUEN', 'Dị ứng'] }).tags).toEqual(['Khách quen', 'Dị ứng']);
  });

  it('ghi chú rỗng là xóa ghi chú, quá 1000 ký tự thì từ chối', () => {
    expect(CustomerUpdate.parse({ note: '  ' }).note).toBe('');
    expect(CustomerUpdate.safeParse({ note: 'a'.repeat(1000) }).success).toBe(true);
    expect(CustomerUpdate.safeParse({ note: 'a'.repeat(1001) }).success).toBe(false);
  });

  it('từ chối nhãn trống, nhãn dài, quá 10 nhãn, trường lạ và yêu cầu trống', () => {
    expect(CustomerUpdate.safeParse({ tags: [' '] }).success).toBe(false);
    expect(CustomerUpdate.safeParse({ tags: ['a'.repeat(31)] }).success).toBe(false);
    expect(CustomerUpdate.safeParse({ tags: Array.from({ length: MAX_CUSTOMER_TAGS + 1 }, (_, i) => `n${i}`) }).success).toBe(false);
    expect(CustomerUpdate.safeParse({ note: 'a', phone: '0912345678' }).success).toBe(false);
    expect(CustomerUpdate.safeParse({}).success).toBe(false);
  });
});
