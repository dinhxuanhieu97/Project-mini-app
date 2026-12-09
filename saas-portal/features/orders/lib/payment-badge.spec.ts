import { cancelQuestion, paymentBadge } from './orders';

describe('thanh toán trên thẻ đơn', () => {
  it('phân biệt trả khi nhận, chờ, thiếu, đủ', () => {
    expect(paymentBadge({ paymentMethod: 'cod', paymentStatus: 'unpaid', paidAmount: 0 }).label).toBe('Trả khi nhận');
    expect(paymentBadge({ paymentMethod: 'bank', paymentStatus: 'unpaid', paidAmount: 0 }).label).toBe('Chờ chuyển khoản');
    expect(paymentBadge({ paymentMethod: 'bank', paymentStatus: 'partial', paidAmount: 40000 }).label).toBe('Chuyển thiếu · đã nhận 40.000đ');
    expect(paymentBadge({ paymentMethod: 'cod', paymentStatus: 'paid', paidAmount: 40000 }).label).toBe('Đã thanh toán');
  });

  it('hủy đơn đã có tiền thì nhắc hoàn tiền', () => {
    expect(cancelQuestion({ code: 'DH-1', paidAmount: 0 })).not.toContain('hoàn tiền');
    expect(cancelQuestion({ code: 'DH-1', paidAmount: 5000 })).toContain('tự hoàn tiền');
  });
});
