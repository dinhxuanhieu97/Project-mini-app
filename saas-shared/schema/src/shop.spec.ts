import { DeleteShopInput, sameShopName } from './template';

describe('sameShopName', () => {
  it('bỏ qua hoa thường, khoảng trắng thừa và cách gõ dấu tiếng Việt', () => {
    expect(sameShopName('  bếp   góc phố ', 'Bếp Góc Phố')).toBe(true);
    expect(sameShopName('Bếp Góc Phố'.normalize('NFD'), 'Bếp Góc Phố'.normalize('NFC'))).toBe(true);
  });

  it('khác tên hoặc thiếu dấu thì không khớp', () => {
    expect(sameShopName('Bep Goc Pho', 'Bếp Góc Phố')).toBe(false);
    expect(sameShopName('', 'Luna Spa')).toBe(false);
  });
});

describe('DeleteShopInput', () => {
  it('cần cả tên và mật khẩu, không nhận trường lạ', () => {
    expect(DeleteShopInput.safeParse({ name: 'Luna Spa', password: 'x' }).success).toBe(true);
    expect(DeleteShopInput.safeParse({ name: 'Luna Spa' }).success).toBe(false);
    expect(DeleteShopInput.safeParse({ name: 'Luna Spa', password: 'x', merchantId: 'y' }).success).toBe(false);
  });
});
