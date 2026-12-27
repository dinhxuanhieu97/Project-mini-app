import { translator } from '../../lib/i18n/messages';
import { createFormat, todayVn } from '../../lib/i18n/format';
import { codesIn, invoiceRef, normalizeCode, vatText } from './platform';

describe('quản trị nạp tiền', () => {
  it('chuẩn hóa mã nạp gõ tay', () => {
    expect(normalizeCode(' nap-5be23 aacc8 ')).toBe('NAP5BE23AACC8');
    expect(normalizeCode('NAP123')).toBeNull();
    expect(normalizeCode('')).toBeNull();
  });
  it('gợi ý mã có trong nội dung', () => {
    expect(codesIn('CT NAP0A1B2C3D4E va nap 5be23aacc8')).toEqual(['NAP0A1B2C3D4E', 'NAP5BE23AACC8']);
    expect(codesIn('chuyen tien')).toEqual([]);
  });
  it('nhãn thuế và số hóa đơn', () => {
    const t = translator('vi'),
      f = createFormat('vi');
    expect([vatText(t, f, 10), vatText(t, f, null)]).toEqual(['VAT 10%', 'Không chịu thuế']);
    expect(invoiceRef(t, f, '1C26TAA', '1', '2026-12-06')).toBe('số 1, ký hiệu 1C26TAA, ngày 6/12/2026');
  });
});

it('ngày theo giờ Việt Nam', () => expect(todayVn(new Date('2026-12-06T18:30:00Z'))).toBe('2026-12-07'));
