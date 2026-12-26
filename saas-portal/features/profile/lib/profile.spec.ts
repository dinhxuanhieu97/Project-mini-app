import { ShopProfile } from '@saas/schema';
import { profileFromForm, profileToForm, withShopName } from './profile';

describe('form thông tin cửa hàng', () => {
  it('bỏ ô trống, cắt khoảng trắng, đúng schema API', () => {
    const out = profileFromForm({ intro: '  Spa  ', phone: '', hours: '   ', zaloOaId: '' });
    expect(out).toEqual({ intro: 'Spa' });
    expect(ShopProfile.safeParse(out).success).toBe(true);
  });

  it('giữ logo khi lưu, bỏ logo thì không gửi', () => {
    const logoId = '0190a5f2-0000-7000-8000-000000000001';
    expect(profileFromForm(profileToForm({}), logoId)).toEqual({ logoId });
    expect(profileFromForm(profileToForm({}))).toEqual({});
  });

  it('đọc lại rồi lưu không mất dữ liệu', () => {
    const p = { intro: 'Dòng 1\nDòng 2', phone: '1900 1234', hours: '9-20h', zaloOaId: '1234567890123456789' };
    expect(profileFromForm(profileToForm(p))).toEqual(p);
  });

  it('chỉ nhận liên hệ: bật thì gửi, tắt thì bỏ trường (S508)', () => {
    expect(profileFromForm(profileToForm({}), undefined, true)).toEqual({ contactOnly: true });
    expect(profileFromForm(profileToForm({}), undefined, false)).toEqual({});
  });

  it('mã Zalo OA chỉ nhận dãy số (S100)', () => {
    expect(ShopProfile.safeParse({ zaloOaId: '1234567890123456789' }).success).toBe(true);
    expect(ShopProfile.safeParse({ zaloOaId: 'oa.zalo.me/abc' }).success).toBe(false);
    expect(ShopProfile.safeParse({ zaloOaId: '123' }).success).toBe(false);
  });
});

describe('Tên cửa hàng', () => {
  it('chỉ gửi khi đã đổi và không trống', () => {
    expect(withShopName({}, ' Tiệm Mới ', 'Cũ')).toEqual({ shopName: 'Tiệm Mới' });
    expect(withShopName({}, 'Cũ ', 'Cũ')).toEqual({});
    expect(withShopName({}, '  ', 'Cũ')).toEqual({});
  });
});
