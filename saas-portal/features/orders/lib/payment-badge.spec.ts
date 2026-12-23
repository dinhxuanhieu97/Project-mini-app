import { cancelQuestion, paymentBadge } from './orders';
import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';

const t = translator('vi', 'orders');
const f = createFormat('vi');

describe('thanh toán trên thẻ đơn', () => {
  it('phân biệt trả khi nhận, chờ, thiếu, đủ', () => {
    expect(paymentBadge({ paymentMethod: 'cod', paymentStatus: 'unpaid', paidAmount: 0 }, t, f).label).toBe('Trả khi nhận');
    expect(paymentBadge({ paymentMethod: 'bank', paymentStatus: 'unpaid', paidAmount: 0 }, t, f).label).toBe('Chờ chuyển khoản');
    expect(paymentBadge({ paymentMethod: 'bank', paymentStatus: 'partial', paidAmount: 40000 }, t, f).label).toBe('Chuyển thiếu · đã nhận 40.000đ');
    expect(paymentBadge({ paymentMethod: 'cod', paymentStatus: 'paid', paidAmount: 40000 }, t, f).label).toBe('Đã thanh toán');
  });

  it('hủy đơn đã có tiền thì nhắc hoàn tiền', () => {
    expect(cancelQuestion({ code: 'DH-1', paidAmount: 0 }, t, f)).not.toContain('hoàn tiền');
    expect(cancelQuestion({ code: 'DH-1', paidAmount: 5000 }, t, f)).toContain('tự hoàn tiền');
  });
});
