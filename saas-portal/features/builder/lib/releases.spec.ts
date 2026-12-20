import { currentVersion } from './releases';

const release = (version: number, published = false) => ({ version, published, createdAt: '2026-12-20T00:00:00Z' });

describe('Phiên bản đang dùng trong xác nhận', () => {
  it('chưa có số phiên bản khi chưa từng xuất bản', () => {
    expect(currentVersion([])).toBeUndefined();
  });

  it('sau khi khôi phục nêu đúng phiên bản đang dùng dù có các bản mới hơn', () => {
    expect(currentVersion([release(3), release(2), release(1, true)])).toBe(1);
  });
});
