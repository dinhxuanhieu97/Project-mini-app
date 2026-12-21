import { portal } from './site';

describe('liên kết sang Portal', () => {
  it('đăng ký mở màn đăng ký', () => {
    expect(portal.register).toMatch(/\/login\?che-do=dang-ky$/);
  });

  it('xem trước và dùng mẫu đúng đường dẫn', () => {
    expect(portal.template('spa')).toBe(`${portal.templates}/spa`);
    expect(portal.useTemplate('spa')).toBe(`${portal.templates}/spa/tao`);
  });
});
