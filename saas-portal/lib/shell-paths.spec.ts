import { isGalleryPath, opensWithoutShop } from './shell-paths';

describe('opensWithoutShop', () => {
  it('Kho mẫu và trang con mở được khi chưa có cửa hàng, để tạo cửa hàng mới', () => {
    for (const path of ['/kho-mau', '/kho-mau/phong-kham-tam-duc', '/kho-mau/phong-kham-tam-duc/tao']) {
      expect(opensWithoutShop(path)).toBe(true);
    }
  });

  it('Cài đặt vẫn mở được để khôi phục cửa hàng', () => {
    expect(opensWithoutShop('/account')).toBe(true);
  });

  it('trang quản lý cửa hàng và đường dẫn chỉ giống tiền tố thì vẫn chỉ hiện câu báo', () => {
    for (const path of ['/', '/orders', '/builder', '/content/product', '/mauxyz', '/account/extra']) {
      expect(opensWithoutShop(path)).toBe(false);
    }
  });
});

describe('isGalleryPath', () => {
  it('chỉ Kho mẫu và trang con dùng trọn bề ngang', () => {
    for (const path of ['/kho-mau', '/kho-mau/spa', '/kho-mau/spa/tao']) expect(isGalleryPath(path)).toBe(true);
    for (const path of ['/', '/account', '/orders', '/mauxyz']) expect(isGalleryPath(path)).toBe(false);
  });
});
