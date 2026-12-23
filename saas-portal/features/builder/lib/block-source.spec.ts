import { translator } from '../../../lib/i18n/messages';
import { blockSource } from './block-source';

const t = translator('vi', 'builder');

describe('nguồn nội dung của khối', () => {
  it('khối banner chỉ sang mục Banner, kèm số lượng và ảnh', () => {
    const s = blockSource('banner', { banners: [{ id: '1', title: 'a', imageUrl: '/a.png' }, { id: '2', title: 'b' }] }, t)!;
    expect(s).toMatchObject({ href: '/content/banner', status: 'Đang hiện: 2 banner.', action: 'Quản lý banner', images: ['/a.png'] });
  });

  it('chưa có nội dung thì mời thêm; chưa tải xong thì không đoán', () => {
    expect(blockSource('news', {}, t)).toMatchObject({ href: '/content/post', action: 'Thêm tin tức', status: 'Chưa có tin tức nào đang hiện.' });
    expect(blockSource('news', undefined, t)).toMatchObject({ status: '', action: 'Quản lý tin tức' });
  });

  it('S101: khối Đầu trang sửa logo ngay trong khối, không còn hộp chỉ sang Thông tin cửa hàng', () => {
    expect(blockSource('header', {}, t)).toBeNull();
    expect(blockSource('header', { profile: { logoUrl: '/l.png' } }, t)).toBeNull();
  });

  it('khối tự nhập nội dung thì không có nguồn', () => {
    expect(blockSource('quick_actions', {}, t)).toBeNull();
  });
});
