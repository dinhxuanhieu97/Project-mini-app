import { blockSource } from './block-source';

describe('nguồn nội dung của khối', () => {
  it('khối banner chỉ sang mục Banner, kèm số lượng và ảnh', () => {
    const s = blockSource('banner', { banners: [{ id: '1', title: 'a', imageUrl: '/a.png' }, { id: '2', title: 'b' }] })!;
    expect(s).toMatchObject({ href: '/content/banner', status: 'Đang hiện: 2 banner.', action: 'Quản lý banner', images: ['/a.png'] });
  });

  it('chưa có nội dung thì mời thêm; chưa tải xong thì không đoán', () => {
    expect(blockSource('news', {})).toMatchObject({ href: '/content/post', action: 'Thêm tin tức', status: 'Chưa có tin tức nào đang hiện.' });
    expect(blockSource('news', undefined)).toMatchObject({ status: '', action: 'Quản lý tin tức' });
  });

  it('S101: khối Đầu trang sửa logo ngay trong khối, không còn hộp chỉ sang Thông tin cửa hàng', () => {
    expect(blockSource('header', {})).toBeNull();
    expect(blockSource('header', { profile: { logoUrl: '/l.png' } })).toBeNull();
  });

  it('khối tự nhập nội dung thì không có nguồn', () => {
    expect(blockSource('quick_actions', {})).toBeNull();
  });
});
