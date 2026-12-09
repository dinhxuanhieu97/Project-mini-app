import { addToGallery, profileWithLogo } from './media-pick';

/** S101: chọn ảnh từ thư viện cho thư viện ảnh sản phẩm và logo cửa hàng. */
describe('addToGallery', () => {
  const a = { id: 'a', url: '/a' };
  const b = { id: 'b', url: '/b' };
  const c = { id: 'c', url: '/c' };

  it('thêm ảnh vào cuối, không sửa danh sách cũ', () => {
    const list = [a];
    expect(addToGallery(list, b, 8)).toEqual([a, b]);
    expect(list).toEqual([a]);
  });

  it('ảnh đã có thì không thêm lần nữa', () => {
    const list = [a, b];
    expect(addToGallery(list, a, 8)).toBe(list);
  });

  it('đủ giới hạn thì không thêm', () => {
    const list = [a, b];
    expect(addToGallery(list, c, 2)).toBe(list);
  });
});

describe('profileWithLogo', () => {
  const p = { intro: 'Spa', phone: '0901234567', logoId: '11111111-1111-4111-8111-111111111111', logoUrl: 'http://x/l.png' };

  it('đổi logo: giữ thông tin khác, bỏ logoUrl chỉ đọc', () => {
    expect(profileWithLogo(p, '22222222-2222-4222-8222-222222222222')).toEqual({ intro: 'Spa', phone: '0901234567', logoId: '22222222-2222-4222-8222-222222222222' });
  });

  it('bỏ logo: xóa logoId', () => {
    expect(profileWithLogo(p, undefined)).toEqual({ intro: 'Spa', phone: '0901234567' });
  });

  it('hồ sơ trống vẫn đặt được logo', () => {
    expect(profileWithLogo({}, '22222222-2222-4222-8222-222222222222')).toEqual({ logoId: '22222222-2222-4222-8222-222222222222' });
  });
});
