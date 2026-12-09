import { codesIn, normalizeCode } from './platform';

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
});
